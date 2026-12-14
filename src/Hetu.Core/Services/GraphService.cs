using System.Linq.Expressions;
using System.Text.Json;
using Hetu.Core.Entities;
using Hetu.Core.Interfaces;
using Hetu.Core.Streaming;
using Hetu.Core.Utilities;
using Hetu.Shared.Common;
using Hetu.Shared.Graph;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Caching.Memory;

namespace Hetu.Core.Services;

public class GraphService : IGraphService
{
    private readonly IUnitOfWork _unitOfWork;
    private readonly ITextGenerationClient _text;
    private readonly ILlmUsageRecorder _usageRecorder;
    private readonly IMemoryCache _cache;
    private readonly CompressionPipelineService _compression;
    private readonly ILocalizer _localizer;
    private const string GraphCacheKey = "graph_data";

    private const string CustomType = "custom";
    private const string DefaultEntityType = "concept";
    private const string DefaultRelationType = "related_to";

    /// <summary>合法的实体类型，同时也是对外暴露的类型清单。</summary>
    private static readonly string[] EntityTypes =
        ["concept", "person", "organization", "technology", "project"];

    /// <summary>合法的关系类型，同时也是对外暴露的类型清单。</summary>
    private static readonly string[] RelationTypes =
        ["belong_to", "related_to", "depends_on", "contains", "compared_with"];

    /// <summary>LLM 偶尔返回缩写，归一化回完整类型名。</summary>
    private static readonly Dictionary<string, string> EntityTypeAliases = new(StringComparer.Ordinal)
    {
        ["org"] = "organization",
        ["tech"] = "technology",
    };

    private static readonly JsonSerializerOptions SseJsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public GraphService(IUnitOfWork unitOfWork, ITextGenerationClient text, ILlmUsageRecorder usageRecorder, IMemoryCache cache, CompressionPipelineService compression, ILocalizer localizer)
    {
        _unitOfWork = unitOfWork;
        _text = text;
        _usageRecorder = usageRecorder;
        _cache = cache;
        _compression = compression;
        _localizer = localizer;
    }

    public async Task<ApiResponse<GraphDataDto>> GetGraphAsync(CancellationToken cancellationToken = default)
    {
        if (_cache.TryGetValue(GraphCacheKey, out GraphDataDto? cached) && cached != null)
            return ApiResponse<GraphDataDto>.Ok(cached);

        var dto = await BuildGraphDataAsync(cancellationToken);
        _cache.Set(GraphCacheKey, dto, new MemoryCacheEntryOptions
        {
            SlidingExpiration = TimeSpan.FromMinutes(5)
        });
        return ApiResponse<GraphDataDto>.Ok(dto);
    }

    public async Task StreamGraphAsync(HttpContext httpContext, CancellationToken cancellationToken = default)
    {
        // Build graph data with a short timeout independent of the SSE cancellation token.
        // The HTTP request's ct may be cancelled by client disconnect before the SSE write
        // phase begins, but we still need to complete the DB query.
        using var buildCts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        var dto = _cache.TryGetValue(GraphCacheKey, out GraphDataDto? cached) && cached != null
            ? cached
            : await BuildGraphDataAsync(buildCts.Token);

        if (!_cache.TryGetValue(GraphCacheKey, out GraphDataDto? _))
        {
            _cache.Set(GraphCacheKey, dto, new MemoryCacheEntryOptions
            {
                SlidingExpiration = TimeSpan.FromMinutes(5)
            });
        }

        httpContext.Response.StartSseStream();

        try
        {
            await WriteSseEventAsync(httpContext.Response.Body, "meta", new { entityCount = dto.Entities.Count, relationCount = dto.Relations.Count }, cancellationToken);
            await WriteSseEventAsync(httpContext.Response.Body, "entities", dto.Entities, cancellationToken);

            const int batchSize = 200;
            for (var i = 0; i < dto.Relations.Count; i += batchSize)
            {
                var batch = dto.Relations.Skip(i).Take(batchSize).ToList();
                await WriteSseEventAsync(httpContext.Response.Body, "relations", batch, cancellationToken);
            }

            await WriteSseEventAsync(httpContext.Response.Body, "done", new { }, cancellationToken);
        }
        catch (OperationCanceledException)
        {
            // Client disconnected — this is expected, not an error
        }
    }

    private async Task<GraphDataDto> BuildGraphDataAsync(CancellationToken cancellationToken)
    {
        var entities = await _unitOfWork.GraphEntities.GetAllAsync(cancellationToken);
        var relations = await _unitOfWork.GraphRelations.GetAllAsync(cancellationToken);

        var entityDict = entities.ToDictionary(e => e.Id);

        // O(N+R) relation count via dictionary precomputation
        var relationCountDict = new Dictionary<Guid, int>();
        foreach (var r in relations)
        {
            relationCountDict.TryGetValue(r.SourceEntityId, out var sc);
            relationCountDict[r.SourceEntityId] = sc + 1;
            relationCountDict.TryGetValue(r.TargetEntityId, out var tc);
            relationCountDict[r.TargetEntityId] = tc + 1;
        }

        return new GraphDataDto
        {
            // 孤立实体（没有任何关系）视为脏数据，不展示
            Entities = entities
                .Where(e => relationCountDict.GetValueOrDefault(e.Id, 0) > 0)
                .Select(e => MapEntity(e, relationCountDict[e.Id]))
                .ToList(),
            Relations = relations
                .Where(r => entityDict.ContainsKey(r.SourceEntityId) && entityDict.ContainsKey(r.TargetEntityId))
                .Select(r => MapRelation(r, entityDict))
                .ToList()
        };
    }

    private static async Task WriteSseEventAsync(Stream responseStream, string eventType, object data, CancellationToken cancellationToken)
    {
        var json = JsonSerializer.Serialize(data, SseJsonOptions);
        var eventBytes = System.Text.Encoding.UTF8.GetBytes($"event: {eventType}\ndata: {json}\n\n");
        await responseStream.WriteAsync(eventBytes, cancellationToken);
        await responseStream.FlushAsync(cancellationToken);
    }

    private void InvalidateGraphCache() => _cache.Remove(GraphCacheKey);

    public async Task<ApiResponse<GraphEntityDetailDto>> GetEntityByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var entity = await _unitOfWork.GraphEntities.GetByIdAsync(id, cancellationToken);
        if (entity == null) return ApiResponse<GraphEntityDetailDto>.Fail(_localizer.T("graph.entityNotFound"));

        // Only query relations involving this entity (not all)
        var relatedRelations = await _unitOfWork.GraphRelations
            .FindAsync(r => r.SourceEntityId == id || r.TargetEntityId == id, cancellationToken);

        // Batch-fetch only the distinct entities referenced by these relations
        var referencedIds = relatedRelations
            .SelectMany(r => new[] { r.SourceEntityId, r.TargetEntityId })
            .Distinct()
            .ToHashSet();
        var allEntities = await _unitOfWork.GraphEntities.GetAllAsync(cancellationToken);
        var entityDict = allEntities
            .Where(e => referencedIds.Contains(e.Id))
            .ToDictionary(e => e.Id);

        var relationDtos = relatedRelations
            .Select(r => MapRelation(r, entityDict))
            .ToList();

        // Batch-fetch source notes in a single query
        var sourceNoteIds = relationDtos
            .Where(r => r.SourceNoteId.HasValue)
            .Select(r => r.SourceNoteId!.Value)
            .Distinct()
            .ToList();

        var sourceNotes = new List<GraphSourceNoteDto>();
        if (sourceNoteIds.Count > 0)
        {
            var notes = await _unitOfWork.Notes.FindAsync(n => sourceNoteIds.Contains(n.Id), cancellationToken);
            sourceNotes = notes.Select(n => new GraphSourceNoteDto { NoteId = n.Id, Title = n.Title }).ToList();
        }

        // Batch-fetch source Wiki pages (with project names for display)
        var sourceWikiIds = relationDtos
            .Where(r => r.SourceWikiDocumentId.HasValue)
            .Select(r => r.SourceWikiDocumentId!.Value)
            .Distinct()
            .ToList();
        var sourceWikiDocuments = new List<GraphSourceWikiDto>();
        if (sourceWikiIds.Count > 0)
        {
            var wikiDocs = await _unitOfWork.WikiDocuments.FindAsync(d => sourceWikiIds.Contains(d.Id), cancellationToken);
            if (wikiDocs.Count > 0)
            {
                var projectIds = wikiDocs.Select(d => d.ProjectId).Distinct().ToList();
                var projects = await _unitOfWork.ManagedProjects.FindAsync(p => projectIds.Contains(p.Id), cancellationToken);
                var projectNames = projects.ToDictionary(p => p.Id, p => p.Name);
                sourceWikiDocuments = wikiDocs
                    .Select(d => new GraphSourceWikiDto
                    {
                        WikiDocumentId = d.Id,
                        ProjectId = d.ProjectId,
                        SetId = d.SetId,
                        Title = d.Title,
                        ProjectName = projectNames.GetValueOrDefault(d.ProjectId) ?? string.Empty,
                    })
                    .ToList();
            }
        }

        return ApiResponse<GraphEntityDetailDto>.Ok(new GraphEntityDetailDto
        {
            Id = entity.Id,
            Name = entity.Name,
            Type = entity.Type,
            Description = entity.Description,
            Metadata = entity.Metadata,
            Relations = relationDtos,
            SourceNotes = sourceNotes,
            SourceWikiDocuments = sourceWikiDocuments,
            CreatedAt = entity.CreatedAt,
            UpdatedAt = entity.UpdatedAt
        });
    }

    public async Task<ApiResponse<GraphEntityDto>> CreateEntityAsync(CreateGraphEntityRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
            return ApiResponse<GraphEntityDto>.Fail(_localizer.T("graph.entityNameRequired"));

        var existing = await _unitOfWork.GraphEntities
            .FindAsync(e => e.Name == request.Name.Trim(), cancellationToken);
        if (existing.Count > 0)
            return ApiResponse<GraphEntityDto>.Fail(_localizer.T("graph.entityNameDuplicated"));

        var entity = new GraphEntity
        {
            Id = Guid.NewGuid(),
            Name = request.Name.Trim(),
            Type = request.Type,
            Description = request.Description,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };

        await _unitOfWork.GraphEntities.AddAsync(entity, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        InvalidateGraphCache();

        return ApiResponse<GraphEntityDto>.Ok(MapEntity(entity, 0));
    }

    public async Task<ApiResponse<GraphEntityDto>> UpdateEntityAsync(Guid id, UpdateGraphEntityRequest request, CancellationToken cancellationToken = default)
    {
        var entity = await _unitOfWork.GraphEntities.GetByIdAsync(id, cancellationToken);
        if (entity == null) return ApiResponse<GraphEntityDto>.Fail(_localizer.T("graph.entityNotFound"));

        if (request.Name != null) entity.Name = request.Name.Trim();
        if (request.Type != null) entity.Type = request.Type;
        if (request.Description != null) entity.Description = request.Description;
        if (request.Metadata != null) entity.Metadata = request.Metadata;
        entity.UpdatedAt = DateTimeOffset.UtcNow;

        await _unitOfWork.GraphEntities.UpdateAsync(entity, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        InvalidateGraphCache();

        var relations = await _unitOfWork.GraphRelations
            .FindAsync(r => r.SourceEntityId == id || r.TargetEntityId == id, cancellationToken);

        return ApiResponse<GraphEntityDto>.Ok(MapEntity(entity, relations.Count));
    }

    public async Task<ApiResponse> DeleteEntityAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var entity = await _unitOfWork.GraphEntities.GetByIdAsync(id, cancellationToken);
        if (entity == null) return ApiResponse.Fail(_localizer.T("graph.entityNotFound"));

        var relations = await _unitOfWork.GraphRelations
            .FindAsync(r => r.SourceEntityId == id || r.TargetEntityId == id, cancellationToken);

        foreach (var rel in relations)
            await _unitOfWork.GraphRelations.DeleteAsync(rel, cancellationToken);

        await _unitOfWork.GraphEntities.DeleteAsync(entity, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        InvalidateGraphCache();

        return ApiResponse.Ok();
    }

    public async Task<ApiResponse<GraphRelationDto>> CreateRelationAsync(CreateGraphRelationRequest request, CancellationToken cancellationToken = default)
    {
        var source = await _unitOfWork.GraphEntities.GetByIdAsync(request.SourceEntityId, cancellationToken);
        var target = await _unitOfWork.GraphEntities.GetByIdAsync(request.TargetEntityId, cancellationToken);

        if (source == null || target == null)
            return ApiResponse<GraphRelationDto>.Fail(_localizer.T("graph.endpointNotFound"));

        var relation = new GraphRelation
        {
            Id = Guid.NewGuid(),
            SourceEntityId = request.SourceEntityId,
            TargetEntityId = request.TargetEntityId,
            RelationType = request.RelationType,
            Description = request.Description,
            Confidence = 1.0,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };

        await _unitOfWork.GraphRelations.AddAsync(relation, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        InvalidateGraphCache();

        return ApiResponse<GraphRelationDto>.Ok(MapRelation(relation, source.Name, target.Name));
    }

    public async Task<ApiResponse> DeleteRelationAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var relation = await _unitOfWork.GraphRelations.GetByIdAsync(id, cancellationToken);
        if (relation == null) return ApiResponse.Fail(_localizer.T("graph.relationNotFound"));

        await _unitOfWork.GraphRelations.DeleteAsync(relation, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        InvalidateGraphCache();

        return ApiResponse.Ok();
    }

    public async Task<ApiResponse<ExtractGraphResultDto>> ExtractFromNoteAsync(Guid noteId, CancellationToken cancellationToken = default)
    {
        var note = await _unitOfWork.Notes.GetByIdAsync(noteId, cancellationToken);
        if (note == null) return ApiResponse<ExtractGraphResultDto>.Fail(_localizer.T("note.notFound"));

        return await ExtractAsync(note.Title, note.Content, noteId, null, noteId, cancellationToken);
    }

    public async Task<ApiResponse<ExtractGraphResultDto>> ExtractFromWikiAsync(Guid wikiDocumentId, CancellationToken cancellationToken = default)
    {
        var document = await _unitOfWork.WikiDocuments.GetByIdAsync(wikiDocumentId, cancellationToken);
        if (document == null) return ApiResponse<ExtractGraphResultDto>.Fail(_localizer.T("wiki.docNotFound"));

        return await ExtractAsync(document.Title, document.Content, null, document.Id, document.Id, cancellationToken);
    }

    /// <summary>
    /// 单轮抽取的公共实现：笔记与 Wiki 页面只是来源不同，压缩、提示词、用量记录与落库完全一致。
    /// </summary>
    private async Task<ApiResponse<ExtractGraphResultDto>> ExtractAsync(
        string title,
        string rawContent,
        Guid? sourceNoteId,
        Guid? sourceWikiDocumentId,
        Guid refId,
        CancellationToken cancellationToken)
    {
        var scenarioModelId = await _text.ResolveScenarioModelAsync("Graph", cancellationToken);

        // 单轮提取：只过算法压缩（跳过 LLM 摘要），不截断——长文靠压缩瘦身，避免提取不全
        var content = await _compression.CompressAlgorithmicAsync(rawContent, cancellationToken);
        var jsonExample = $$"""
            {
              "entities": [
                {"name": "实体名称", "type": "{{string.Join('|', EntityTypes)}}", "description": "简短描述"}
              ],
              "relations": [
                {"source": "实体名称", "target": "实体名称", "relation": "{{string.Join('|', RelationTypes)}}", "description": "关系描述"}
              ]
            }
            """;
        var prompt = $$"""
            请从以下文档内容中提取关键实体和它们之间的关系。

            标题：{{title}}

            内容：
            {{content}}

            请以 JSON 格式返回，不要包含任何其他文字或 markdown 代码块标记：
            {{jsonExample}}

            注意：
            - type 必须是 {{string.Join('、', EntityTypes)}} 之一
            - relation 必须是 {{string.Join('、', RelationTypes)}} 之一
            - 只提取真正重要的实体和关系，不要过度提取
            """;

        // 调用模型：拿正文的同时取用量与延迟，供请求日志展示
        var clock = System.Diagnostics.Stopwatch.StartNew();
        var callResult = await _text.ChatJsonWithUsageAsync<ExtractionResult>(
            scenarioModelId,
            [new LlmChatMessage { Role = "user", Content = prompt }],
            new ChatOptions
            {
                ModelId = string.Empty,
                SystemPrompt = "你是知识图谱提取助手。只输出 JSON，不要输出其他内容。",
            },
            cancellationToken: cancellationToken);
        clock.Stop();
        if (string.IsNullOrWhiteSpace(callResult.Content))
            return ApiResponse<ExtractGraphResultDto>.Fail(_localizer.T("graph.modelUnavailable"));

        await _usageRecorder.RecordAsync(
            LlmUsageSources.Graph,
            callResult.Usage,
            refId: refId,
            modelId: scenarioModelId,
            // 输入=压缩前估算（实际发送 + 被压缩的内容增量），压缩后=实际发送 prompt
            inputTokens: LlmTokenEstimator.Estimate(prompt)
                + LlmTokenEstimator.Estimate(rawContent) - LlmTokenEstimator.Estimate(content),
            compressedTokens: LlmTokenEstimator.Estimate(prompt),
            latencyMs: (int)clock.ElapsedMilliseconds,
            contentPreview: title,
            ct: cancellationToken);

        var extracted = ParseExtractionResult(callResult.Content);
        if (extracted == null)
            return ApiResponse<ExtractGraphResultDto>.Fail(_localizer.T("graph.parseFailed"));

        var result = await ApplyExtractionResultAsync(extracted, sourceNoteId, sourceWikiDocumentId, cancellationToken);
        InvalidateGraphCache();

        return ApiResponse<ExtractGraphResultDto>.Ok(result);
    }

    public async Task<ApiResponse> MergeEntitiesAsync(MergeGraphEntitiesRequest request, CancellationToken cancellationToken = default)
    {
        var keepEntity = await _unitOfWork.GraphEntities.GetByIdAsync(request.KeepEntityId, cancellationToken);
        var mergeEntity = await _unitOfWork.GraphEntities.GetByIdAsync(request.MergeEntityId, cancellationToken);

        if (keepEntity == null || mergeEntity == null)
            return ApiResponse.Fail(_localizer.T("graph.entityNotFound"));

        var mergeRelations = await _unitOfWork.GraphRelations
            .FindAsync(r => r.SourceEntityId == request.MergeEntityId || r.TargetEntityId == request.MergeEntityId, cancellationToken);

        foreach (var rel in mergeRelations)
        {
            if (rel.SourceEntityId == request.MergeEntityId)
                rel.SourceEntityId = request.KeepEntityId;
            if (rel.TargetEntityId == request.MergeEntityId)
                rel.TargetEntityId = request.KeepEntityId;

            if (rel.SourceEntityId == rel.TargetEntityId)
            {
                await _unitOfWork.GraphRelations.DeleteAsync(rel, cancellationToken);
            }
            else
            {
                await _unitOfWork.GraphRelations.UpdateAsync(rel, cancellationToken);
            }
        }

        await _unitOfWork.GraphEntities.DeleteAsync(mergeEntity, cancellationToken);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        InvalidateGraphCache();

        return ApiResponse.Ok();
    }

    public Task<ApiResponse<List<string>>> GetEntityTypesAsync(CancellationToken cancellationToken = default) =>
        Task.FromResult(ApiResponse<List<string>>.Ok([.. EntityTypes, CustomType]));

    public Task<ApiResponse<List<string>>> GetRelationTypesAsync(CancellationToken cancellationToken = default) =>
        Task.FromResult(ApiResponse<List<string>>.Ok([.. RelationTypes, CustomType]));

    private async Task<ExtractGraphResultDto> ApplyExtractionResultAsync(
        ExtractionResult extracted,
        Guid? sourceNoteId,
        Guid? sourceWikiDocumentId,
        CancellationToken cancellationToken)
    {
        var result = new ExtractGraphResultDto();
        var allEntities = await _unitOfWork.GraphEntities.GetAllAsync(cancellationToken);
        var entityNameMap = allEntities.ToDictionary(e => e.Name.ToLowerInvariant(), e => e);

        var createdEntities = new Dictionary<string, GraphEntity>(StringComparer.OrdinalIgnoreCase);

        foreach (var e in extracted.Entities)
        {
            if (string.IsNullOrWhiteSpace(e.Name)) continue;
            var name = e.Name.Trim();

            if (entityNameMap.TryGetValue(name.ToLowerInvariant(), out var existing))
            {
                createdEntities[name] = existing;
                result.SkippedEntities++;
                continue;
            }

            if (createdEntities.TryGetValue(name, out var alreadyCreated))
            {
                result.SkippedEntities++;
                continue;
            }

            var newEntity = new GraphEntity
            {
                Id = Guid.NewGuid(),
                Name = name,
                Type = NormalizeEntityType(e.Type),
                Description = e.Description,
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow
            };

            await _unitOfWork.GraphEntities.AddAsync(newEntity, cancellationToken);
            createdEntities[name] = newEntity;
            result.NewEntities++;
        }

        await _unitOfWork.SaveChangesAsync(cancellationToken);

        foreach (var r in extracted.Relations)
        {
            if (string.IsNullOrWhiteSpace(r.Source) || string.IsNullOrWhiteSpace(r.Target)) continue;

            if (!createdEntities.TryGetValue(r.Source.Trim(), out var sourceEntity) &&
                !entityNameMap.TryGetValue(r.Source.Trim().ToLowerInvariant(), out sourceEntity))
                continue;

            if (!createdEntities.TryGetValue(r.Target.Trim(), out var targetEntity) &&
                !entityNameMap.TryGetValue(r.Target.Trim().ToLowerInvariant(), out targetEntity))
                continue;

            if (sourceEntity.Id == targetEntity.Id) continue;

            var existingRelations = await _unitOfWork.GraphRelations
                .FindAsync(rel => rel.SourceEntityId == sourceEntity.Id &&
                                  rel.TargetEntityId == targetEntity.Id &&
                                  rel.RelationType == NormalizeRelationType(r.Relation), cancellationToken);

            if (existingRelations.Count > 0)
            {
                result.SkippedRelations++;
                continue;
            }

            var relation = new GraphRelation
            {
                Id = Guid.NewGuid(),
                SourceEntityId = sourceEntity.Id,
                TargetEntityId = targetEntity.Id,
                RelationType = NormalizeRelationType(r.Relation),
                Description = r.Description,
                Confidence = 0.8,
                SourceNoteId = sourceNoteId,
                SourceWikiDocumentId = sourceWikiDocumentId,
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow
            };

            await _unitOfWork.GraphRelations.AddAsync(relation, cancellationToken);
            result.NewRelations++;
        }

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return result;
    }

    private static ExtractionResult? ParseExtractionResult(string response) =>
        LlmJsonExtractor.Deserialize<ExtractionResult>(response);

    private static string NormalizeEntityType(string? type)
    {
        if (string.IsNullOrWhiteSpace(type)) return DefaultEntityType;

        var value = type.Trim().ToLowerInvariant();
        if (EntityTypeAliases.TryGetValue(value, out var aliased)) return aliased;
        return EntityTypes.Contains(value) ? value : DefaultEntityType;
    }

    private static string NormalizeRelationType(string? type)
    {
        if (string.IsNullOrWhiteSpace(type)) return DefaultRelationType;

        var value = type.Trim().ToLowerInvariant();
        return RelationTypes.Contains(value) ? value : DefaultRelationType;
    }

    private static GraphEntityDto MapEntity(GraphEntity entity, int relationCount) => new()
    {
        Id = entity.Id,
        Name = entity.Name,
        Type = entity.Type,
        Description = entity.Description,
        Metadata = entity.Metadata,
        RelationCount = relationCount,
        CreatedAt = entity.CreatedAt,
        UpdatedAt = entity.UpdatedAt
    };

    private static GraphRelationDto MapRelation(
        GraphRelation relation,
        IReadOnlyDictionary<Guid, GraphEntity> entities) =>
        MapRelation(relation, EntityName(entities, relation.SourceEntityId), EntityName(entities, relation.TargetEntityId));

    private static GraphRelationDto MapRelation(GraphRelation relation, string sourceName, string targetName) => new()
    {
        Id = relation.Id,
        SourceEntityId = relation.SourceEntityId,
        SourceEntityName = sourceName,
        TargetEntityId = relation.TargetEntityId,
        TargetEntityName = targetName,
        RelationType = relation.RelationType,
        Description = relation.Description,
        Confidence = relation.Confidence,
        SourceNoteId = relation.SourceNoteId,
        SourceWikiDocumentId = relation.SourceWikiDocumentId,
        CreatedAt = relation.CreatedAt
    };

    private static string EntityName(IReadOnlyDictionary<Guid, GraphEntity> entities, Guid id) =>
        entities.TryGetValue(id, out var entity) ? entity.Name : string.Empty;

    public Task CleanUpByNoteIdAsync(Guid noteId, CancellationToken cancellationToken = default)
        => CleanUpRelationsAsync(r => r.SourceNoteId == noteId, cancellationToken);

    /// <summary>删除 Wiki 页面（或整套 Wiki）时清理它们抽取出的关系与随之孤立的实体</summary>
    public Task CleanUpByWikiDocumentIdsAsync(IReadOnlyCollection<Guid> wikiDocumentIds, CancellationToken cancellationToken = default)
    {
        if (wikiDocumentIds.Count == 0) return Task.CompletedTask; // 没有来源则无需清理
        var ids = wikiDocumentIds.ToHashSet();
        return CleanUpRelationsAsync(
            r => r.SourceWikiDocumentId != null && ids.Contains(r.SourceWikiDocumentId.Value),
            cancellationToken);
    }

    private async Task CleanUpRelationsAsync(
        Expression<Func<GraphRelation, bool>> sourceFilter,
        CancellationToken cancellationToken)
    {
        // 1. 找到该来源抽取的所有关系（包括已软删除的）
        var sourceRelations = await _unitOfWork.GraphRelations
            .FindAsync(sourceFilter, cancellationToken);

        // 2. 软删除这些关系
        foreach (var rel in sourceRelations)
        {
            rel.IsDeleted = true;
            rel.DeletedAt = DateTimeOffset.UtcNow;
            await _unitOfWork.GraphRelations.UpdateAsync(rel, cancellationToken);
        }

        // 先落库再判断孤立实体：后续查询走 AsNoTracking，未提交的软删除在数据库里仍算「有效关系」
        if (sourceRelations.Count > 0)
            await _unitOfWork.SaveChangesAsync(cancellationToken);

        // 3. 收集涉及的实体 ID，批量判断是否变成孤立实体（一次 Contains 查询，避免逐实体查库）
        var involvedEntityIds = new HashSet<Guid>();
        foreach (var rel in sourceRelations)
        {
            involvedEntityIds.Add(rel.SourceEntityId);
            involvedEntityIds.Add(rel.TargetEntityId);
        }

        var deletedEntityIds = new HashSet<Guid>();
        if (involvedEntityIds.Count > 0)
        {
            var remainingRelations = await _unitOfWork.GraphRelations
                .FindAsync(r => !r.IsDeleted && (involvedEntityIds.Contains(r.SourceEntityId) || involvedEntityIds.Contains(r.TargetEntityId)), cancellationToken);
            var stillReferenced = new HashSet<Guid>();
            foreach (var rel in remainingRelations)
            {
                stillReferenced.Add(rel.SourceEntityId);
                stillReferenced.Add(rel.TargetEntityId);
            }

            var orphanIds = involvedEntityIds.Where(id => !stillReferenced.Contains(id)).ToList();
            if (orphanIds.Count > 0)
            {
                var orphanEntities = await _unitOfWork.GraphEntities.FindAsync(e => orphanIds.Contains(e.Id), cancellationToken);
                foreach (var entity in orphanEntities)
                {
                    await _unitOfWork.GraphEntities.DeleteAsync(entity, cancellationToken);
                    deletedEntityIds.Add(entity.Id);
                }
            }
        }

        // 4. 兜底：清理历史遗留的孤立实体（无任何存留关系）
        var liveRelations = await _unitOfWork.GraphRelations
            .FindAsync(r => !r.IsDeleted, cancellationToken);
        var liveEntityIds = new HashSet<Guid>();
        foreach (var live in liveRelations)
        {
            liveEntityIds.Add(live.SourceEntityId);
            liveEntityIds.Add(live.TargetEntityId);
        }

        // 跳过第 3 步已删除的：同键再 Attach 一个实例会抛跟踪冲突
        var orphans = (await _unitOfWork.GraphEntities.GetAllAsync(cancellationToken))
            .Where(e => !liveEntityIds.Contains(e.Id) && !deletedEntityIds.Contains(e.Id))
            .ToList();
        foreach (var orphan in orphans)
        {
            await _unitOfWork.GraphEntities.DeleteAsync(orphan, cancellationToken);
        }

        if (sourceRelations.Count == 0 && orphans.Count == 0) return;

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        InvalidateGraphCache();
    }

    public async Task RestoreByNoteIdAsync(Guid noteId, CancellationToken cancellationToken = default)
    {
        // 1. 找到该笔记被软删除的关系（忽略查询过滤器）
        var noteRelations = await _unitOfWork.GraphRelations
            .FindIgnoreQueryFilterAsync(r => r.SourceNoteId == noteId && r.IsDeleted, cancellationToken);

        if (noteRelations.Count == 0) return;

        // 2. 恢复这些关系
        foreach (var rel in noteRelations)
        {
            rel.IsDeleted = false;
            rel.DeletedAt = null;
            await _unitOfWork.GraphRelations.UpdateAsync(rel, cancellationToken);
        }

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        InvalidateGraphCache();
    }

    public async Task<ApiResponse<List<GraphEntityDto>>> SearchEntitiesAsync(string query, string? type = null, int topK = 10, CancellationToken cancellationToken = default)
    {
        var normalizedQuery = query.Trim().ToLowerInvariant();
        var entities = await _unitOfWork.GraphEntities.FindAsync(
            e => (e.Name.ToLowerInvariant().Contains(normalizedQuery) ||
                  (e.Description != null && e.Description.ToLowerInvariant().Contains(normalizedQuery))) &&
                 (type == null || e.Type == type),
            cancellationToken);

        var result = entities
            .Take(topK)
            .Select(e => MapEntity(e, 0))
            .ToList();

        return ApiResponse<List<GraphEntityDto>>.Ok(result);
    }

    private class ExtractionResult
    {
        public List<ExtractedEntity> Entities { get; set; } = [];
        public List<ExtractedRelation> Relations { get; set; } = [];
    }

    private class ExtractedEntity
    {
        public string Name { get; set; } = string.Empty;
        public string Type { get; set; } = "concept";
        public string? Description { get; set; }
    }

    private class ExtractedRelation
    {
        public string Source { get; set; } = string.Empty;
        public string Target { get; set; } = string.Empty;
        public string Relation { get; set; } = "related_to";
        public string? Description { get; set; }
    }
}

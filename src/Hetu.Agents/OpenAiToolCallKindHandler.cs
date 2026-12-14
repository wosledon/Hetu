using System.ClientModel.Primitives;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Hetu.Agents;

/// <summary>
/// 兼容层：部分 OpenAI 兼容提供方（如 StepFun）在 tool_calls 分片里下发 <c>"type": ""</c>，
/// 而 OpenAI SDK 只接受 <c>"function"</c>，反序列化会抛 <see cref="ArgumentOutOfRangeException"/>。
/// 这里在 HTTP 层把 tool_calls 里的空 type 补成 function，其余内容原样透传。
/// </summary>
internal sealed class OpenAiToolCallKindHandler : DelegatingHandler
{
    private static readonly Lazy<PipelineTransport> SharedTransport = new(CreateTransport);

    public static PipelineTransport Transport => SharedTransport.Value;

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken)
    {
        var response = await base.SendAsync(request, cancellationToken).ConfigureAwait(false);
        var original = response.Content;
        if (original is null || !IsChatCompletions(request.RequestUri))
            return response;

        var mediaType = original.Headers.ContentType?.MediaType;
        if (string.Equals(mediaType, "text/event-stream", StringComparison.OrdinalIgnoreCase))
        {
            var source = await original.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false);
            var replacement = new StreamContent(new ToolCallKindNormalizingStream(source));
            CopyHeaders(original, replacement, contentLength: null);
            response.Content = replacement;
        }
        else if (string.Equals(mediaType, "application/json", StringComparison.OrdinalIgnoreCase))
        {
            var json = await original.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
            var normalized = ToolCallKindNormalizer.Normalize(json);
            if (!string.Equals(normalized, json, StringComparison.Ordinal))
            {
                var replacement = new StringContent(normalized, Encoding.UTF8);
                CopyHeaders(original, replacement, Encoding.UTF8.GetByteCount(normalized));
                response.Content = replacement;
                original.Dispose();
            }
        }

        return response;
    }

    private static PipelineTransport CreateTransport()
    {
        var client = new HttpClient(new OpenAiToolCallKindHandler
        {
            InnerHandler = new HttpClientHandler { AllowAutoRedirect = false },
        })
        {
            // 超时由 OpenAI SDK 的 Pipeline 按请求控制，HttpClient 默认 100 秒会提前打断长请求
            Timeout = Timeout.InfiniteTimeSpan,
        };
        return new HttpClientPipelineTransport(client);
    }

    private static bool IsChatCompletions(Uri? uri)
        => uri is not null
           && uri.AbsolutePath.TrimEnd('/').EndsWith("/chat/completions", StringComparison.OrdinalIgnoreCase);

    private static void CopyHeaders(HttpContent source, HttpContent target, long? contentLength)
    {
        foreach (var header in source.Headers)
        {
            if (string.Equals(header.Key, "Content-Length", StringComparison.OrdinalIgnoreCase)
                || string.Equals(header.Key, "Content-Type", StringComparison.OrdinalIgnoreCase))
                continue;
            target.Headers.TryAddWithoutValidation(header.Key, header.Value);
        }

        target.Headers.ContentType = source.Headers.ContentType;
        target.Headers.ContentLength = contentLength;
    }

    internal sealed class ToolCallKindNormalizingStream : Stream
    {
        private readonly StreamReader _reader;
        private byte[] _pending = [];
        private int _pendingOffset;
        private bool _completed;

        public ToolCallKindNormalizingStream(Stream source)
        {
            _reader = new StreamReader(
                source,
                Encoding.UTF8,
                detectEncodingFromByteOrderMarks: false,
                leaveOpen: false);
        }

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override int Read(byte[] buffer, int offset, int count)
            => ReadAsync(buffer.AsMemory(offset, count), CancellationToken.None).GetAwaiter().GetResult();

        public override Task<int> ReadAsync(
            byte[] buffer,
            int offset,
            int count,
            CancellationToken cancellationToken)
            => ReadAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

        public override async ValueTask<int> ReadAsync(
            Memory<byte> buffer,
            CancellationToken cancellationToken = default)
        {
            if (buffer.IsEmpty)
                return 0;

            if (_pendingOffset >= _pending.Length)
                await FillAsync(cancellationToken).ConfigureAwait(false);

            if (_pendingOffset >= _pending.Length)
                return 0;

            var count = Math.Min(buffer.Length, _pending.Length - _pendingOffset);
            _pending.AsMemory(_pendingOffset, count).CopyTo(buffer);
            _pendingOffset += count;
            return count;
        }

        private async ValueTask FillAsync(CancellationToken cancellationToken)
        {
            if (_completed)
                return;

            var line = await _reader.ReadLineAsync(cancellationToken).ConfigureAwait(false);
            if (line is null)
            {
                _completed = true;
                _pending = [];
                _pendingOffset = 0;
                return;
            }

            var normalized = ToolCallKindNormalizer.NormalizeSseLine(line);
            _pending = Encoding.UTF8.GetBytes(normalized + "\n");
            _pendingOffset = 0;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
                _reader.Dispose();
            base.Dispose(disposing);
        }

        public override void Flush()
        {
        }

        public override long Length => throw new NotSupportedException();

        public override long Position
        {
            get => throw new NotSupportedException();
            set => throw new NotSupportedException();
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}

/// <summary>把 chat/completions 响应里 tool_calls 的空 <c>type</c> 归一化为 function。</summary>
internal static class ToolCallKindNormalizer
{
    public static string Normalize(string json)
    {
        if (json.IndexOf("\"tool_calls\"", StringComparison.Ordinal) < 0)
            return json;

        try
        {
            var node = JsonNode.Parse(json);
            return node is not null && NormalizeNode(node) ? node.ToJsonString() : json;
        }
        catch (JsonException)
        {
            return json;
        }
    }

    public static string NormalizeSseLine(string line)
    {
        if (line.StartsWith('\uFEFF'))
            line = line[1..];

        if (!line.StartsWith("data:", StringComparison.Ordinal))
            return line;

        var payload = line[5..].TrimStart();
        if (payload.Length == 0
            || payload.Equals("[DONE]", StringComparison.Ordinal)
            || payload.IndexOf("\"tool_calls\"", StringComparison.Ordinal) < 0)
            return line;

        var normalized = Normalize(payload);
        return string.Equals(normalized, payload, StringComparison.Ordinal) ? line : "data: " + normalized;
    }

    private static bool NormalizeNode(JsonNode node)
    {
        var changed = false;
        switch (node)
        {
            case JsonObject obj:
                foreach (var (name, value) in obj.ToList())
                {
                    if (name == "tool_calls" && value is JsonArray calls)
                        changed |= NormalizeToolCalls(calls);
                    if (value is not null)
                        changed |= NormalizeNode(value);
                }
                break;
            case JsonArray array:
                foreach (var item in array)
                {
                    if (item is not null)
                        changed |= NormalizeNode(item);
                }
                break;
        }

        return changed;
    }

    private static bool NormalizeToolCalls(JsonArray calls)
    {
        var changed = false;
        foreach (var item in calls)
        {
            if (item is not JsonObject call || !call.TryGetPropertyValue("type", out var kind))
                continue;

            var isEmpty = kind is null
                          || (kind is JsonValue value
                              && value.TryGetValue<string>(out var text)
                              && string.IsNullOrEmpty(text));
            if (!isEmpty)
                continue;

            call["type"] = "function";
            changed = true;
        }

        return changed;
    }
}

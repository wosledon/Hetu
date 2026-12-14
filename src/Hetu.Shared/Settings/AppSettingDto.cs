namespace Hetu.Shared.Settings;

public class AppSettingDto
{
    public string Key { get; set; } = string.Empty;
    public string? Value { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public class UpdateAppSettingRequest
{
    public string Key { get; set; } = string.Empty;
    public string? Value { get; set; }
}

public class AppSettingsSnapshotDto
{
    public string AppName { get; set; } = "Hetu";
    public string AssistantName { get; set; } = "AI 助手";
    /// <summary>助手人设/性格描述，拼入 system prompt 用于身份认知</summary>
    public string AssistantPersona { get; set; } = string.Empty;
    public string Theme { get; set; } = "system";
    /// <summary>主题配色（全软件强调色）：blue / violet / cyan / emerald / amber / rose</summary>
    public string ThemeAccent { get; set; } = "blue";
    /// <summary>画布背景：solid / dawn / dusk / grid / dots / aurora</summary>
    public string Background { get; set; } = "solid";
    /// <summary>工作区区域配色：default / mist / sand / sage / lilac / graphite</summary>
    public string RegionPalette { get; set; } = "default";
    /// <summary>毛玻璃（亚克力）材质开关：true 开启、false 关闭</summary>
    public string GlassEffect { get; set; } = "true";
    /// <summary>界面字体：system（默认）/ sans（黑体）/ serif（衬线）</summary>
    public string FontFamily { get; set; } = "system";
    /// <summary>正文字号（px，作用于 html，rem 体系整体缩放）</summary>
    public string FontSize { get; set; } = "16";
    /// <summary>界面缩放（百分比，100 = 原始大小）</summary>
    public string UiZoom { get; set; } = "100";
    /// <summary>界面语言：zh 或 en</summary>
    public string Language { get; set; } = "zh";
    public string GraphAutoExtract { get; set; } = "false";
    public string AutoEmbedding { get; set; } = "false";
    /// <summary>默认对话模型 ID</summary>
    public string? DefaultChatModelId { get; set; }
    /// <summary>默认文档 Chunk 模型 ID（用于知识库分块总结）</summary>
    public string? DefaultChunkModelId { get; set; }
    /// <summary>快速模型 ID（用于轻量级任务）</summary>
    public string? DefaultFastModelId { get; set; }
    /// <summary>默认 Embedding 模型 ID</summary>
    public string? DefaultEmbeddingModelId { get; set; }
    /// <summary>Wiki 生成默认模型 ID（空则回退「分块模型 → 默认对话模型」）</summary>
    public string? DefaultWikiModelId { get; set; }
    /// <summary>知识图谱抽取默认模型 ID（空则回退默认对话模型）</summary>
    public string? DefaultGraphModelId { get; set; }
    /// <summary>笔记 AI（总结/翻译等）默认模型 ID（空则回退「分块模型 → 默认对话模型」）</summary>
    public string? DefaultNoteAiModelId { get; set; }
    /// <summary>上下文窗口消息数（null 表示不限制）</summary>
    public int? ContextWindowSize { get; set; }
    /// <summary>导航菜单项（JSON 数组字符串，如 '["/tags","/graph"]'）</summary>
    public string PinnedNavItems { get; set; } = "[]";
    /// <summary>固定区导航菜单项（JSON 数组字符串，有序）：始终显示在导航中，不受开关控制；null 表示未配置，用内置默认</summary>
    public string? FixedNavItems { get; set; }
    /// <summary>动态区导航菜单项（JSON 数组字符串，有序）：是否显示由 PinnedNavItems 决定；null 表示未配置，用内置默认</summary>
    public string? DynamicNavItems { get; set; }
    /// <summary>动态区在导航中直接显示的最大条目数（超出收进「更多」）；null/0 表示不限</summary>
    public string? DynamicNavLimit { get; set; }
    /// <summary>二级菜单样式：flat 或 collapsed</summary>
    public string SecondaryMenuStyle { get; set; } = "flat";
    /// <summary>主导航菜单样式：top（顶部横栏）或 vertical（左侧垂直胶囊）</summary>
    public string NavStyle { get; set; } = "top";
    /// <summary>关闭主窗口时最小化到系统托盘、保持后台运行（仅桌面客户端生效）</summary>
    public string CloseToTray { get; set; } = "true";
}

public class DatabaseConnectionRequest
{
    public string Provider { get; set; } = "Sqlite";
    public string ConnectionString { get; set; } = string.Empty;
}

public class DatabaseConnectionTestResult
{
    public bool CanConnect { get; set; }
    public bool VectorExtensionAvailable { get; set; }
    public string? Message { get; set; }
}

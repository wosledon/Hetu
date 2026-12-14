using System.ClientModel;
using System.ClientModel.Primitives;
using System.Net;
using System.Text;
using Hetu.Agents;
using OpenAI;
using OpenAI.Chat;

namespace Hetu.Core.Tests;

public class OpenAiToolCallKindHandlerTests
{
    private const string StreamingChunk =
        """data: {"id":"chatcmpl-1","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"","function":{"name":"read_file","arguments":""}}]}}]}""";

    [Fact]
    public async Task SendAsync_StreamingEmptyToolCallType_RewritesToFunction()
    {
        using var client = CreateClient(StreamingChunk);
        using var response = await client.SendAsync(CreateRequest());

        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("\"type\":\"function\"", body);
        Assert.DoesNotContain("\"type\":\"\"", body);
    }

    [Fact]
    public async Task SendAsync_JsonEmptyToolCallType_RewritesToFunction()
    {
        const string json =
            """{"choices":[{"message":{"role":"assistant","tool_calls":[{"id":"call_1","type":"","function":{"name":"read_file","arguments":"{}"}}]}}]}""";
        using var client = CreateClient(json, "application/json");
        using var response = await client.SendAsync(CreateRequest());

        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("\"type\":\"function\"", body);
    }

    [Fact]
    public async Task SendAsync_StreamingContentChunkWithoutToolCalls_KeepsBody()
    {
        const string sse = """data: {"choices":[{"index":0,"delta":{"content":"hi"}}]}""";
        using var client = CreateClient(sse);
        using var response = await client.SendAsync(CreateRequest());

        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("\"content\":\"hi\"", body);
        Assert.DoesNotContain("tool_calls", body);
    }

    [Fact]
    public async Task OpenAiSdk_StreamingEmptyToolCallType_IsParsedAsFunction()
    {
        using var httpClient = new HttpClient(new OpenAiToolCallKindHandler
        {
            InnerHandler = new StubHandler(StreamingChunk + "\n\ndata: [DONE]\n\n"),
        })
        {
            Timeout = Timeout.InfiniteTimeSpan,
        };
        var openAi = new OpenAIClient(
            new ApiKeyCredential("test"),
            new OpenAIClientOptions
            {
                Endpoint = new Uri("http://localhost/v1"),
                Transport = new HttpClientPipelineTransport(httpClient),
            });

        var updates = new List<StreamingChatCompletionUpdate>();
        await foreach (var update in openAi.GetChatClient("step-5").CompleteChatStreamingAsync(
                           [new UserChatMessage("hi")]))
        {
            updates.Add(update);
        }

        var toolCall = Assert.Single(updates.SelectMany(update => update.ToolCallUpdates));
        Assert.Equal(ChatToolCallKind.Function, toolCall.Kind);
    }

    private static HttpClient CreateClient(string body, string contentType = "text/event-stream")
        => new(new OpenAiToolCallKindHandler
        {
            InnerHandler = new StubHandler(body, contentType),
        });

    private static HttpRequestMessage CreateRequest()
        => new(HttpMethod.Post, "http://localhost/v1/chat/completions");

    private sealed class StubHandler : HttpMessageHandler
    {
        private readonly string _body;
        private readonly string _contentType;

        public StubHandler(string body, string contentType = "text/event-stream")
        {
            _body = body;
            _contentType = contentType;
        }

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
            => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(_body, Encoding.UTF8, _contentType),
            });
    }
}

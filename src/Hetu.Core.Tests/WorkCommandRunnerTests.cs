using Hetu.Core.Interfaces;
using Hetu.Core.Services.Tools;
using Hetu.Core.Services.Work;
using Hetu.Shared.Work;
using Microsoft.Extensions.Configuration;
using NSubstitute;

namespace Hetu.Core.Tests;

public class WorkCommandRunnerTests
{
    [Fact]
    public void Quote_本地执行器_按当前OS包裹危险字符()
    {
        var runner = new LocalCommandRunner(Path.GetTempPath());

        // $() 与反引号在双引号里会被 shell 展开，单引号包裹后必须是字面量
        Assert.Equal("'a$(calc)`x'", runner.Quote("a$(calc)`x"));

        var quoted = runner.Quote("it's");
        if (OperatingSystem.IsWindows())
            Assert.Equal("'it''s'", quoted);
        else
            Assert.Equal("'it'\\''s'", quoted);
    }

    [Fact]
    public void Quote_SSH执行器_远端恒为POSIX转义()
    {
        var project = new Hetu.Core.Entities.WorkProject { RootPath = "/repo", ConnectionType = "Ssh", SshHost = "host" };
        var runner = new SshCommandRunner(project, _ => null);

        // 即使本机是 Windows，远端 shell 也是 POSIX：撇号用 '\'' 而不是 PowerShell 的 ''
        Assert.Equal("'it'\\''s'", runner.Quote("it's"));
        Assert.Equal("'a$(calc)'", runner.Quote("a$(calc)"));
    }

    [Fact]
    public async Task CreateAsync_GitHub_标题转义跟随执行器而非本地OS()
    {
        var runner = Substitute.For<IWorkCommandRunner>();
        runner.IsRemote.Returns(true);
        runner.Quote(Arg.Any<string>()).Returns(ci => $"«{ci.Arg<string>()}»");
        runner.RunAsync(Arg.Any<string>(), Arg.Any<string?>(), Arg.Any<CancellationToken>(), Arg.Any<TimeSpan?>())
            .Returns(Task.FromResult(new WorkCommandResult(1, string.Empty, string.Empty)));

        var client = WorkPrClient.ForRunner(runner);
        var status = new WorkPrStatusDto { IsRepo = true, Tool = "gh", Branch = "main", BaseBranch = "main" };
        await client.CreateAsync(new CreateWorkPrRequest { Title = "it's", BaseBranch = "main" }, status);

        await runner.Received().RunAsync(
            Arg.Is<string>(c => c.Contains("pr create") && c.Contains("--title «it's»")),
            Arg.Any<string?>(), Arg.Any<CancellationToken>(), Arg.Any<TimeSpan?>());
    }

    [Fact]
    public async Task CreateAsync_GitLab_走mrCreate而不是gh()
    {
        var runner = Substitute.For<IWorkCommandRunner>();
        runner.Quote(Arg.Any<string>()).Returns(ci => $"'{ci.Arg<string>()}'");
        runner.RunAsync(Arg.Any<string>(), Arg.Any<string?>(), Arg.Any<CancellationToken>(), Arg.Any<TimeSpan?>())
            .Returns(Task.FromResult(new WorkCommandResult(1, string.Empty, string.Empty)));

        var client = WorkPrClient.ForRunner(runner);
        var status = new WorkPrStatusDto { IsRepo = true, Tool = "glab", Branch = "main", BaseBranch = "main" };
        await client.CreateAsync(new CreateWorkPrRequest { Title = "t", BaseBranch = "main" }, status);

        await runner.Received().RunAsync(
            Arg.Is<string>(c => c.Contains("glab mr create") && c.Contains("--target-branch")),
            Arg.Any<string?>(), Arg.Any<CancellationToken>(), Arg.Any<TimeSpan?>());
    }
}

public class RunCommandToolTests
{
    private static RunCommandTool CreateTool()
    {
        var config = Substitute.For<IConfiguration>();
        config.GetSection("Tools:RunCommand:DeniedCommands").Returns(Substitute.For<IConfigurationSection>());
        return new RunCommandTool(config);
    }

    [Fact]
    public async Task ExecuteAsync_链式命令含危险段_被拒绝()
    {
        var result = await CreateTool().ExecuteAsync("""{"command":"dir & del x"}""");

        Assert.True(result.IsError);
        Assert.Contains("del", result.Content);
    }

    [Fact]
    public async Task ExecuteAsync_shell解释器承载任意命令_被拒绝()
    {
        var result = await CreateTool().ExecuteAsync("""{"command":"powershell -Command Remove-Item x"}""");

        Assert.True(result.IsError);
        Assert.Contains("powershell", result.Content);
    }

    [Fact]
    public async Task ExecuteAsync_参数内嵌双引号_被拒绝()
    {
        var result = await CreateTool().ExecuteAsync("""{"command":"echo","args":["a\"b"]}""");

        Assert.True(result.IsError);
        Assert.Contains("引号", result.Content);
    }
}
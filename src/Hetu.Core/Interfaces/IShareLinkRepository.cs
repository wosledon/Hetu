using Hetu.Core.Entities;

namespace Hetu.Core.Interfaces;

public interface IShareLinkRepository : IRepository<ShareLink>
{
    /// <summary>原子自增浏览次数：并发查看同一分享链接时读改写会丢计数</summary>
    Task IncrementViewCountAsync(Guid id, CancellationToken cancellationToken = default);
}
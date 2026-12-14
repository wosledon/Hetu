using Hetu.Core.Entities;
using Hetu.Core.Interfaces;
using Hetu.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace Hetu.Infrastructure.Repositories;

public class ShareLinkRepository : EfRepository<ShareLink>, IShareLinkRepository
{
    public ShareLinkRepository(HetuDbContext context) : base(context)
    {
    }

    public Task IncrementViewCountAsync(Guid id, CancellationToken cancellationToken = default)
        => DbSet
            .Where(l => l.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(l => l.ViewCount, l => l.ViewCount + 1), cancellationToken);
}
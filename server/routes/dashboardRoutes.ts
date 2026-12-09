import { Router } from 'express';
import { db } from '../db.ts';
import { authenticateJWT } from '../middleware/auth.ts';
import type { DashboardSummary } from '../../src/types/itam.ts';

const router = Router();

router.use(authenticateJWT);

router.get('/', async (req, res) => {
  const scope = req.auth!.activeCompanyId;
  const [assets, maintenanceLogs, sites, companies, allActivity] = await Promise.all([
    db.getAssets(scope),
    db.getMaintenanceLogs(scope),
    db.getSites(scope),
    db.getCompanies(),
    db.getActivityLogs(scope),
  ]);
  const recentActivity = allActivity.slice(0, 12);

  const categoryMap = new Map<string, { count: number; value: number }>();
  let inStock = 0;
  let allocatedToSites = 0;
  let allocatedToUsers = 0;
  let inMaintenance = 0;
  let retired = 0;
  let totalAssetValue = 0;

  for (const a of assets) {
    if (a.Status === 'In Stock') inStock++;
    else if (a.Status === 'In Maintenance') inMaintenance++;
    else if (a.Status === 'Retired') retired++;

    if (a.AllocationType === 'Site') allocatedToSites++;
    else if (a.AllocationType === 'User') allocatedToUsers++;

    totalAssetValue += Number(a.PurchasePrice) || 0;
    const prev = categoryMap.get(a.Category) ?? { count: 0, value: 0 };
    categoryMap.set(a.Category, {
      count: prev.count + 1,
      value: prev.value + (Number(a.PurchasePrice) || 0),
    });
  }

  const totalMaintenanceSpend = maintenanceLogs.reduce(
    (sum, m) => sum + (Number(m.Cost) || 0),
    0
  );

  const byCategory = Array.from(categoryMap.entries())
    .map(([category, stats]) => ({ category, count: stats.count, value: stats.value }))
    .sort((a, b) => b.count - a.count);

  const siteCounts = new Map<number, number>();
  for (const a of assets) {
    if (a.AllocationType === 'Site' && a.AllocatedSiteID) {
      siteCounts.set(a.AllocatedSiteID, (siteCounts.get(a.AllocatedSiteID) ?? 0) + 1);
    }
  }

  const topSites = sites
    .map((s) => {
      const comp = companies.find((c) => c.CompanyID === s.CompanyID);
      return {
        siteId: s.SiteID,
        siteName: s.SiteName,
        clientName: s.ClientName,
        companyName: comp?.CompanyName ?? '',
        assetCount: siteCounts.get(s.SiteID) ?? 0,
      };
    })
    .sort((a, b) => b.assetCount - a.assetCount)
    .slice(0, 6);

  const summary: DashboardSummary = {
    totalAssets: assets.length,
    inStock,
    allocatedToSites,
    allocatedToUsers,
    inMaintenance,
    retired,
    totalMaintenanceSpend,
    totalAssetValue,
    byCategory,
    topSites,
    recentActivity,
  };

  res.json(summary);
});

export default router;

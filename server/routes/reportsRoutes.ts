import { Router } from 'express';
import { db } from '../db.ts';
import { authenticateJWT } from '../middleware/auth.ts';
import type {
  MaintenanceVsPurchaseRow,
  SiteAllocationReportRow,
} from '../../src/types/itam.ts';

const router = Router();

router.use(authenticateJWT);

router.get('/', async (req, res) => {
  try {
    const scope = req.auth!.activeCompanyId;
    const [assets, sites, users, categories, maintenanceLogs, companies, history] =
      await Promise.all([
        db.getAssets(scope),
        db.getSites(scope),
        db.getUsers(scope),
        db.getCategories(scope),
        db.getMaintenanceLogs(scope),
        db.getCompanies(),
        db.getAllocationHistory(scope),
      ]);

    // Build ordered unique category column list (always starting with standard 6)
    const standardOrder = ['Laptop', 'Desktop', 'Tablet', 'Smartphone', 'Normal Phone', 'Dongle'];
    const extraCats = Array.from(
      new Set([
        ...categories.map((c) => c.CategoryName),
        ...assets.map((a) => a.Category),
      ])
    ).filter((c) => !standardOrder.includes(c));
    const categoryColumns = [...standardOrder, ...extraCats];

    // 1. Site-Wise Allocation Matrix Report
    const siteWiseRows: SiteAllocationReportRow[] = sites.map((site) => {
      const comp = companies.find((c) => c.CompanyID === site.CompanyID);
      const counts: Record<string, number> = {};
      for (const col of categoryColumns) {
        counts[col] = 0;
      }
      const siteAssets = assets.filter(
        (a) => a.AllocationType === 'Site' && a.AllocatedSiteID === site.SiteID
      );
      for (const asset of siteAssets) {
        counts[asset.Category] = (counts[asset.Category] ?? 0) + 1;
      }
      return {
        siteId: site.SiteID,
        companyId: site.CompanyID,
        companyName: comp?.CompanyName ?? '',
        siteCode: site.SiteCode,
        siteName: site.SiteName,
        clientName: site.ClientName,
        location: site.Location,
        categoryCounts: counts,
        total: siteAssets.length,
      };
    });

    // 2. User-Wise Allocation Report
    const userWiseRows = assets
      .filter((a) => a.AllocationType === 'User' && a.AllocatedUserID !== null)
      .map((a) => {
        const user = users.find((u) => u.UserID === a.AllocatedUserID);
        const openAlloc = history.find((h) => h.AssetID === a.AssetID && h.ReturnedDate === null);
        return {
          assetId: a.AssetID,
          companyName: a.CompanyName ?? '',
          assetTag: a.AssetTag,
          category: a.Category,
          brandModel: `${a.Brand} ${a.Model}`,
          serialNumber: a.SerialNumber,
          employeeCode: user?.EmployeeCode ?? '',
          employeeName: user?.FullName ?? '',
          department: user?.Department ?? '',
          email: user?.Email ?? '',
          assignedDate: openAlloc?.AssignedDate ?? a.PurchaseDate,
          purchasePrice: a.PurchasePrice,
        };
      });

    // 3. Maintenance Cost vs Purchase Price Report
    const maintenanceVsPurchaseRows: MaintenanceVsPurchaseRow[] = assets.map((a) => {
      const assetMaint = maintenanceLogs.filter((m) => m.AssetID === a.AssetID);
      const totalMaint = assetMaint.reduce((sum, m) => sum + (Number(m.Cost) || 0), 0);
      const price = Number(a.PurchasePrice) || 0;
      const ratio = price > 0 ? Number(((totalMaint / price) * 100).toFixed(1)) : 0;
      return {
        assetId: a.AssetID,
        companyId: a.CompanyID,
        companyName: a.CompanyName ?? '',
        assetTag: a.AssetTag,
        category: a.Category,
        model: `${a.Brand} ${a.Model}`,
        status: a.Status,
        purchasePrice: price,
        totalMaintenanceCost: totalMaint,
        repairCount: assetMaint.length,
        costRatioPercent: ratio,
      };
    });

    res.json({
      categoryColumns,
      siteWiseRows,
      userWiseRows,
      maintenanceVsPurchaseRows,
    });
  } catch {
    res.status(500).json({ error: 'Failed to generate reports.' });
  }
});

export default router;

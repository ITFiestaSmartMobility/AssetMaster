import { Router } from 'express';
import { db } from '../db.ts';
import { authenticateJWT, formatPerformer, requireRoles } from '../middleware/auth.ts';

const router = Router();

router.use(authenticateJWT);

router.get('/', async (req, res) => {
  try {
    const scope = req.auth!.activeCompanyId;
    const [logs, assets, vendors] = await Promise.all([
      db.getMaintenanceLogs(scope),
      db.getAssets(scope),
      db.getVendors(scope),
    ]);

    const totalSpend = logs.reduce((sum, l) => sum + (Number(l.Cost) || 0), 0);
    const spendByAsset = new Map<
      number,
      { assetTag: string; model: string; totalCost: number; count: number }
    >();
    for (const log of logs) {
      const prev = spendByAsset.get(log.AssetID) ?? {
        assetTag: log.AssetTag ?? `#${log.AssetID}`,
        model: log.AssetModel ?? '',
        totalCost: 0,
        count: 0,
      };
      prev.totalCost += Number(log.Cost) || 0;
      prev.count += 1;
      spendByAsset.set(log.AssetID, prev);
    }

    const highestCostAssets = Array.from(spendByAsset.entries())
      .map(([assetId, info]) => ({ assetId, ...info }))
      .sort((a, b) => b.totalCost - a.totalCost)
      .slice(0, 5);

    res.json({
      logs,
      assets,
      vendors,
      summary: {
        totalSpend,
        totalRecords: logs.length,
        inProgressCount: logs.filter((l) => l.Status === 'In Progress').length,
        highestCostAssets,
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to load maintenance logs.' });
  }
});

router.post('/', requireRoles('Super Admin', 'Admin', 'IT Technician'), async (req, res) => {
  try {
    const { AssetID, ServiceVendorID, MaintenanceDate, IssueDescription, WorkPerformed, Cost, Status } =
      req.body ?? {};
    if (!AssetID || !IssueDescription) {
      res.status(400).json({ error: 'Asset and Issue Description are required.' });
      return;
    }

    const log = await db.createMaintenanceLog(
      req.auth!.activeCompanyId,
      {
        AssetID: Number(AssetID),
        ServiceVendorID: ServiceVendorID ? Number(ServiceVendorID) : null,
        MaintenanceDate,
        IssueDescription,
        WorkPerformed: WorkPerformed ?? '',
        Cost: Number(Cost) || 0,
        Status: Status || 'Scheduled',
      },
      formatPerformer(req.auth!)
    );
    res.status(201).json({ log });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to create maintenance record.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

router.put('/:id', requireRoles('Super Admin', 'Admin', 'IT Technician'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid maintenance ID.' });
      return;
    }
    const log = await db.updateMaintenanceLog(
      id,
      req.auth!.activeCompanyId,
      req.body ?? {},
      formatPerformer(req.auth!)
    );
    res.json({ log });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update maintenance record.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

router.delete('/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid maintenance ID.' });
      return;
    }
    await db.deleteMaintenanceLog(id, req.auth!.activeCompanyId, formatPerformer(req.auth!));
    res.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete maintenance record.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

export default router;

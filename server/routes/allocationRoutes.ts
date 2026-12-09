import { Router } from 'express';
import { db } from '../db.ts';
import { authenticateJWT, formatPerformer, requireRoles } from '../middleware/auth.ts';

const router = Router();

router.use(authenticateJWT);

router.get('/', async (req, res) => {
  const scope = req.auth!.activeCompanyId;
  const [assets, users, sites, history] = await Promise.all([
    db.getAssets(scope),
    db.getUsers(scope),
    db.getSites(scope),
    db.getAllocationHistory(scope),
  ]);

  res.json({
    assets,
    users,
    sites,
    history,
  });
});

router.post('/allocate', requireRoles('Super Admin', 'Admin', 'IT Technician'), async (req, res) => {
  try {
    const { AssetID, AllocationType, AllocatedUserID, AllocatedSiteID, Remarks } = req.body ?? {};
    const updated = await db.allocateAsset(
      req.auth!.activeCompanyId,
      {
        AssetID: Number(AssetID),
        AllocationType,
        AllocatedUserID: AllocatedUserID ? Number(AllocatedUserID) : null,
        AllocatedSiteID: AllocatedSiteID ? Number(AllocatedSiteID) : null,
        Remarks,
      },
      formatPerformer(req.auth!)
    );
    res.json({ asset: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Allocation failed.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant allocation is forbidden.' : msg,
    });
  }
});

router.post('/return', requireRoles('Super Admin', 'Admin', 'IT Technician'), async (req, res) => {
  try {
    const { AssetID, Remarks } = req.body ?? {};
    const updated = await db.returnAsset(
      Number(AssetID),
      req.auth!.activeCompanyId,
      String(Remarks ?? ''),
      formatPerformer(req.auth!)
    );
    res.json({ asset: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Return failed.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant return is forbidden.' : msg,
    });
  }
});

export default router;

import { Router } from 'express';
import { db } from '../db.ts';
import {
  authenticateJWT,
  formatPerformer,
  requireRoles,
  resolveTargetCompanyForCreate,
} from '../middleware/auth.ts';

const router = Router();

router.use(authenticateJWT);

router.get('/', async (req, res) => {
  const scope = req.auth!.activeCompanyId;
  const [assets, categories, vendors, purchaseOrders, users, sites] = await Promise.all([
    db.getAssets(scope),
    db.getCategories(scope),
    db.getVendors(scope),
    db.getPurchaseOrders(scope),
    db.getUsers(scope),
    db.getSites(scope),
  ]);

  res.json({
    assets,
    categories,
    vendors,
    purchaseOrders,
    users,
    sites,
  });
});

router.post('/', requireRoles('Super Admin', 'Admin', 'IT Technician'), async (req, res) => {
  try {
    const companyId = await resolveTargetCompanyForCreate(req);
    const {
      AssetTag,
      Category,
      Brand,
      Model,
      SerialNumber,
      Specifications,
      PurchaseOrderID,
      VendorID,
      PurchaseDate,
      PurchasePrice,
      WarrantyExpiry,
      Status,
    } = req.body ?? {};

    if (!AssetTag || !Category || !Brand || !Model || !SerialNumber) {
      res
        .status(400)
        .json({ error: 'Asset Tag, Category, Brand, Model, and Serial Number are required.' });
      return;
    }

    const asset = await db.createAsset(
      companyId,
      {
        AssetTag,
        Category,
        Brand,
        Model,
        SerialNumber,
        Specifications: Specifications ?? {},
        PurchaseOrderID: PurchaseOrderID ? Number(PurchaseOrderID) : null,
        VendorID: VendorID ? Number(VendorID) : null,
        PurchaseDate,
        PurchasePrice: Number(PurchasePrice) || 0,
        WarrantyExpiry,
        Status: Status || 'In Stock',
      },
      formatPerformer(req.auth!)
    );

    res.status(201).json({ asset });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create asset.' });
  }
});

router.post('/import', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const companyId = await resolveTargetCompanyForCreate(req);
    const { rows } = req.body ?? {};
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'Excel import requires at least one valid row.' });
      return;
    }

    const result = await db.importAssetsBulk(companyId, rows, formatPerformer(req.auth!));
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk Excel import failed.' });
  }
});

router.put('/:id', requireRoles('Super Admin', 'Admin', 'IT Technician'), async (req, res) => {
  try {
    const assetId = Number(req.params.id);
    if (!Number.isInteger(assetId) || assetId <= 0) {
      res.status(400).json({ error: 'Invalid asset ID.' });
      return;
    }
    const updated = await db.updateAsset(
      assetId,
      req.auth!.activeCompanyId,
      req.body ?? {},
      formatPerformer(req.auth!)
    );
    res.json({ asset: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update asset.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

router.delete('/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const assetId = Number(req.params.id);
    if (!Number.isInteger(assetId) || assetId <= 0) {
      res.status(400).json({ error: 'Invalid asset ID.' });
      return;
    }
    await db.deleteAsset(assetId, req.auth!.activeCompanyId, formatPerformer(req.auth!));
    res.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete asset.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

export default router;

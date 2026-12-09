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
  try {
    const scope = req.auth!.activeCompanyId;
    const [purchaseOrders, vendors] = await Promise.all([
      db.getPurchaseOrders(scope),
      db.getVendors(scope),
    ]);
    res.json({ purchaseOrders, vendors });
  } catch {
    res.status(500).json({ error: 'Failed to load procurement records.' });
  }
});

router.get('/purchase-orders/:id/assets', async (req, res) => {
  try {
    const poId = Number(req.params.id);
    const scope = req.auth!.activeCompanyId;
    const [purchaseOrders, allAssets] = await Promise.all([
      db.getPurchaseOrders(scope),
      db.getAssets(scope),
    ]);
    const po = purchaseOrders.find((p) => p.PurchaseOrderID === poId);
    if (!po) {
      res.status(404).json({ error: 'Purchase order not found in current workspace.' });
      return;
    }
    const assets = allAssets.filter((a) => a.PurchaseOrderID === poId);
    res.json({ purchaseOrder: po, assets });
  } catch {
    res.status(500).json({ error: 'Failed to load purchase order assets.' });
  }
});

// Vendors CRUD (Admin & Super Admin ONLY)
router.post('/vendors', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const companyId = await resolveTargetCompanyForCreate(req);
    const { VendorName, ContactPerson, Phone, Email, Address } = req.body ?? {};
    if (!VendorName || !ContactPerson || !Email) {
      res.status(400).json({ error: 'Vendor Name, Contact Person, and Email are required.' });
      return;
    }
    const vendor = await db.createVendor(
      companyId,
      { VendorName, ContactPerson, Phone: Phone ?? '', Email, Address: Address ?? '' },
      formatPerformer(req.auth!)
    );
    res.status(201).json({ vendor });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create vendor.' });
  }
});

router.put('/vendors/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const vendor = await db.updateVendor(
      Number(req.params.id),
      req.auth!.activeCompanyId,
      req.body ?? {},
      formatPerformer(req.auth!)
    );
    res.json({ vendor });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update vendor.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

router.delete('/vendors/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    await db.deleteVendor(
      Number(req.params.id),
      req.auth!.activeCompanyId,
      formatPerformer(req.auth!)
    );
    res.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete vendor.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

// Purchase Orders CRUD (Admin & Super Admin ONLY)
router.post('/purchase-orders', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const companyId = await resolveTargetCompanyForCreate(req);
    const { PONumber, VendorID, OrderDate, TotalAmount, Notes } = req.body ?? {};
    if (!PONumber || !VendorID || !OrderDate) {
      res.status(400).json({ error: 'PO Number, Vendor, and Order Date are required.' });
      return;
    }
    const purchaseOrder = await db.createPurchaseOrder(
      companyId,
      {
        PONumber,
        VendorID: Number(VendorID),
        OrderDate,
        TotalAmount: Number(TotalAmount) || 0,
        Notes: Notes ?? '',
      },
      formatPerformer(req.auth!)
    );
    res.status(201).json({ purchaseOrder });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create PO.' });
  }
});

router.put('/purchase-orders/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const purchaseOrder = await db.updatePurchaseOrder(
      Number(req.params.id),
      req.auth!.activeCompanyId,
      req.body ?? {},
      formatPerformer(req.auth!)
    );
    res.json({ purchaseOrder });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update PO.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

router.delete('/purchase-orders/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    await db.deletePurchaseOrder(
      Number(req.params.id),
      req.auth!.activeCompanyId,
      formatPerformer(req.auth!)
    );
    res.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete PO.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

export default router;

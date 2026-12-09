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
    const [users, sites, categories] = await Promise.all([
      db.getUsers(scope),
      db.getSites(scope),
      db.getCategories(scope),
    ]);
    res.json({ users, sites, categories });
  } catch {
    res.status(500).json({ error: 'Failed to load master records.' });
  }
});

// ==================== USERS (INDIVIDUAL EMPLOYEES) ====================
router.post('/users', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const companyId = await resolveTargetCompanyForCreate(req);
    const { EmployeeCode, FullName, Department, Email, Phone, IsActive } = req.body ?? {};
    if (!EmployeeCode || !FullName || !Department || !Email) {
      res.status(400).json({ error: 'Employee Code, Full Name, Department, and Email are required.' });
      return;
    }
    const user = await db.createUser(
      companyId,
      { EmployeeCode, FullName, Department, Email, Phone: Phone ?? '', IsActive: IsActive ?? true },
      formatPerformer(req.auth!)
    );
    res.status(201).json({ user });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create employee.' });
  }
});

router.put('/users/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const user = await db.updateUser(
      Number(req.params.id),
      req.auth!.activeCompanyId,
      req.body ?? {},
      formatPerformer(req.auth!)
    );
    res.json({ user });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update employee.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

router.delete('/users/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    await db.deleteUser(
      Number(req.params.id),
      req.auth!.activeCompanyId,
      formatPerformer(req.auth!)
    );
    res.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete employee.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

// ==================== CLIENT SITES ====================
router.post('/sites', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const companyId = await resolveTargetCompanyForCreate(req);
    const { SiteCode, SiteName, ClientName, Location, SiteContact, IsActive } = req.body ?? {};
    if (!SiteCode || !SiteName || !ClientName || !Location) {
      res.status(400).json({ error: 'Site Code, Site Name, Client Name, and Location are required.' });
      return;
    }
    const site = await db.createSite(
      companyId,
      {
        SiteCode,
        SiteName,
        ClientName,
        Location,
        SiteContact: SiteContact ?? '',
        IsActive: IsActive ?? true,
      },
      formatPerformer(req.auth!)
    );
    res.status(201).json({ site });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create site.' });
  }
});

router.put('/sites/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const site = await db.updateSite(
      Number(req.params.id),
      req.auth!.activeCompanyId,
      req.body ?? {},
      formatPerformer(req.auth!)
    );
    res.json({ site });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update site.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

router.delete('/sites/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    await db.deleteSite(
      Number(req.params.id),
      req.auth!.activeCompanyId,
      formatPerformer(req.auth!)
    );
    res.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete site.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

// ==================== ASSET CATEGORIES ====================
router.post('/categories', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const companyId = await resolveTargetCompanyForCreate(req);
    const { CategoryName, Description } = req.body ?? {};
    if (!CategoryName) {
      res.status(400).json({ error: 'Category Name is required.' });
      return;
    }
    const category = await db.createCategory(
      companyId,
      { CategoryName, Description: Description ?? '' },
      formatPerformer(req.auth!)
    );
    res.status(201).json({ category });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create category.' });
  }
});

router.put('/categories/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    const category = await db.updateCategory(
      Number(req.params.id),
      req.auth!.activeCompanyId,
      req.body ?? {},
      formatPerformer(req.auth!)
    );
    res.json({ category });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update category.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

router.delete('/categories/:id', requireRoles('Super Admin', 'Admin'), async (req, res) => {
  try {
    await db.deleteCategory(
      Number(req.params.id),
      req.auth!.activeCompanyId,
      formatPerformer(req.auth!)
    );
    res.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete category.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant access is forbidden.' : msg,
    });
  }
});

export default router;

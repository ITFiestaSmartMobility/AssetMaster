import { Router } from 'express';
import { db } from '../db.ts';
import { authenticateJWT, formatPerformer } from '../middleware/auth.ts';
import type { ActivityModule } from '../../src/types/itam.ts';

const router = Router();

router.use(authenticateJWT);

router.get('/activity-logs', async (req, res) => {
  try {
    const module = typeof req.query.module === 'string' ? req.query.module : undefined;
    const actionType = typeof req.query.actionType === 'string' ? req.query.actionType : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const logs = await db.getActivityLogs(req.auth!.activeCompanyId, {
      module,
      actionType,
      search,
    });

    res.json({ logs });
  } catch {
    res.status(500).json({ error: 'Failed to load activity logs.' });
  }
});

router.post('/activity-logs/export', async (req, res) => {
  try {
    const { module, entityReference, summary } = req.body ?? {};
    const validModules: ActivityModule[] = [
      'Companies',
      'Auth',
      'Assets',
      'Allocations',
      'Maintenance',
      'Procurement',
      'Masters',
      'Reports',
      'UserManagement',
    ];
    const resolvedModule: ActivityModule = validModules.includes(module) ? module : 'Reports';

    const entry = await db.logActivity({
      companyId: req.auth!.activeCompanyId,
      module: resolvedModule,
      actionType: 'EXPORT',
      performedBy: formatPerformer(req.auth!),
      entityReference: String(entityReference || 'Excel Export'),
      summary: String(summary || `Exported ${resolvedModule} data to Excel (.xlsx)`),
    });

    res.status(201).json({ log: entry });
  } catch {
    res.status(500).json({ error: 'Failed to record export log.' });
  }
});

router.get('/search', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (!q) {
      res.json({ companies: [], assets: [], users: [], sites: [] });
      return;
    }

    const scope = req.auth!.activeCompanyId;
    const [allCompanies, allAssets, allUsers, allSites] = await Promise.all([
      req.auth!.role === 'Super Admin' ? db.getCompanies() : Promise.resolve([]),
      db.getAssets(scope),
      db.getUsers(scope),
      db.getSites(scope),
    ]);

    const companies = allCompanies
      .filter(
        (c) =>
          c.CompanyName.toLowerCase().includes(q) ||
          c.CompanyCode.toLowerCase().includes(q) ||
          c.Industry.toLowerCase().includes(q)
      )
      .slice(0, 5);

    const assets = allAssets
      .filter(
        (a) =>
          a.AssetTag.toLowerCase().includes(q) ||
          a.SerialNumber.toLowerCase().includes(q) ||
          a.Model.toLowerCase().includes(q) ||
          a.Brand.toLowerCase().includes(q) ||
          a.Category.toLowerCase().includes(q)
      )
      .slice(0, 6);

    const users = allUsers
      .filter(
        (u) =>
          u.FullName.toLowerCase().includes(q) ||
          u.EmployeeCode.toLowerCase().includes(q) ||
          u.Email.toLowerCase().includes(q) ||
          u.Department.toLowerCase().includes(q)
      )
      .slice(0, 5);

    const sites = allSites
      .filter(
        (s) =>
          s.SiteName.toLowerCase().includes(q) ||
          s.SiteCode.toLowerCase().includes(q) ||
          s.ClientName.toLowerCase().includes(q) ||
          s.Location.toLowerCase().includes(q)
      )
      .slice(0, 5);

    res.json({ companies, assets, users, sites });
  } catch {
    res.status(500).json({ error: 'Search failed.' });
  }
});

export default router;

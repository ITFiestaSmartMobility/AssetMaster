import { Router } from 'express';
import { db } from '../db.ts';
import { authenticateJWT, formatPerformer, requireRoles } from '../middleware/auth.ts';

const router = Router();

router.use(authenticateJWT, requireRoles('Super Admin'));

router.get('/', async (_req, res) => {
  const [companies, allAssets, allUsers, allAccounts] = await Promise.all([
    db.getCompanies(),
    db.getAssets(null),
    db.getUsers(null),
    db.getAccounts(null),
  ]);

  const enriched = companies.map((c) => {
    const companyAssets = allAssets.filter((a) => a.CompanyID === c.CompanyID);
    const companyUsers = allUsers.filter((u) => u.CompanyID === c.CompanyID && u.IsActive);
    const companyAccounts = allAccounts.filter((a) => a.CompanyID === c.CompanyID && a.IsActive);
    return {
      ...c,
      assetCount: companyAssets.length,
      activeUserCount: companyUsers.length,
      loginAccountCount: companyAccounts.length,
    };
  });

  res.json({
    companies: enriched,
    stats: {
      totalCompanies: companies.length,
      activeCompanies: companies.filter((c) => c.Status === 'Active').length,
      totalAssetsAcrossPlatform: allAssets.length,
      totalActiveUsers: allUsers.filter((u) => u.IsActive).length,
    },
  });
});

router.post('/', async (req, res) => {
  try {
    const { CompanyCode, CompanyName, Industry, PrimaryContact, Email, adminAccount } =
      req.body ?? {};
    if (!CompanyCode || !CompanyName || !Industry || !PrimaryContact || !Email) {
      res.status(400).json({ error: 'All company profile fields are required.' });
      return;
    }
    if (adminAccount?.Password && String(adminAccount.Password).length < 8) {
      res.status(400).json({ error: 'Initial Company Admin password must be at least 8 characters.' });
      return;
    }

    const result = await db.createCompany(
      { CompanyCode, CompanyName, Industry, PrimaryContact, Email, adminAccount },
      formatPerformer(req.auth!)
    );
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create company.' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const companyId = Number(req.params.id);
    if (!Number.isInteger(companyId) || companyId <= 0) {
      res.status(400).json({ error: 'Invalid company ID.' });
      return;
    }
    const updated = await db.updateCompany(
      companyId,
      req.body ?? {},
      formatPerformer(req.auth!)
    );
    res.json({ company: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update company.' });
  }
});

export default router;

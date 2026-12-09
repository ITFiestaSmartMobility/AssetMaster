import { Router } from 'express';
import { db } from '../db.ts';
import { authenticateJWT, formatPerformer, requireRoles } from '../middleware/auth.ts';
import type { Role } from '../../src/types/itam.ts';

const router = Router();

// User & Role Management strictly restricted to Super Admin and Company Admin
router.use(authenticateJWT, requireRoles('Super Admin', 'Admin'));

router.get('/', async (req, res) => {
  try {
    const scope = req.auth!.activeCompanyId;
    const [accounts, allCompanies] = await Promise.all([
      db.getAccounts(scope),
      db.getCompanies(),
    ]);
    const companies =
      req.auth!.role === 'Super Admin'
        ? allCompanies
        : allCompanies.filter((c) => c.CompanyID === req.auth!.companyId);

    res.json({ accounts, companies });
  } catch {
    res.status(500).json({ error: 'Failed to load user management records.' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { FullName, Email, Password, Role: targetRole, CompanyID, IsActive } = req.body ?? {};
    if (!FullName || !Email || !Password || !targetRole) {
      res.status(400).json({ error: 'Full Name, Email, Password, and Role are required.' });
      return;
    }
    if (String(Password).length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const allowedRoles: Role[] = ['Super Admin', 'Admin', 'IT Technician', 'Read-Only Viewer'];
    if (!allowedRoles.includes(targetRole)) {
      res.status(400).json({ error: 'Invalid role specified.' });
      return;
    }

    // Company Admin strict constraints: cannot create Super Admins, locked to own CompanyID
    if (req.auth!.role !== 'Super Admin') {
      if (targetRole === 'Super Admin') {
        res.status(403).json({ error: 'Company Admins cannot create Super Admin accounts.' });
        return;
      }
      const account = await db.createAccount(
        {
          CompanyID: req.auth!.companyId,
          FullName,
          Email,
          Password,
          Role: targetRole,
          IsActive: IsActive ?? true,
        },
        formatPerformer(req.auth!)
      );
      res.status(201).json({ account });
      return;
    }

    // Super Admin path
    const resolvedCompanyId =
      targetRole === 'Super Admin'
        ? null
        : CompanyID
        ? Number(CompanyID)
        : req.auth!.activeCompanyId;

    if (targetRole !== 'Super Admin' && !resolvedCompanyId) {
      res.status(400).json({ error: 'Select a company for tenant-level accounts.' });
      return;
    }

    const account = await db.createAccount(
      {
        CompanyID: resolvedCompanyId,
        FullName,
        Email,
        Password,
        Role: targetRole,
        IsActive: IsActive ?? true,
      },
      formatPerformer(req.auth!)
    );
    res.status(201).json({ account });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create account.' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const accountId = Number(req.params.id);
    if (!Number.isInteger(accountId) || accountId <= 0) {
      res.status(400).json({ error: 'Invalid account ID.' });
      return;
    }

    const { FullName, Role: targetRole, IsActive, Password, CompanyID } = req.body ?? {};
    if (Password !== undefined && Password !== '' && String(Password).length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    if (req.auth!.role !== 'Super Admin' && targetRole === 'Super Admin') {
      res.status(403).json({ error: 'Company Admins cannot elevate accounts to Super Admin.' });
      return;
    }

    const updated = await db.updateAccount(
      accountId,
      req.auth!.activeCompanyId,
      {
        FullName,
        Role: targetRole,
        IsActive,
        Password,
        CompanyID:
          req.auth!.role === 'Super Admin' && CompanyID !== undefined ? CompanyID : undefined,
      },
      formatPerformer(req.auth!)
    );
    res.json({ account: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update account.';
    res.status(msg === 'FORBIDDEN_TENANT' ? 403 : 400).json({
      error: msg === 'FORBIDDEN_TENANT' ? 'Cross-tenant user management is forbidden.' : msg,
    });
  }
});

export default router;

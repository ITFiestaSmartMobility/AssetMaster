import { Router } from 'express';
import { db } from '../db.ts';
import { authenticateJWT, formatPerformer, requireRoles } from '../middleware/auth.ts';
import { signAuthToken, verifyPassword } from '../security.ts';

const router = Router();

router.get('/status', async (_req, res) => {
  try {
    const needsSetup = await db.needsBootstrap();
    res.json({
      needsSetup,
      persistenceMode: db.getPersistenceMode(),
    });
  } catch {
    res.status(500).json({ error: 'Failed to inspect server authentication status.' });
  }
});

router.post('/bootstrap', async (req, res) => {
  try {
    const needsSetup = await db.needsBootstrap();
    if (!needsSetup) {
      res.status(403).json({
        error: 'Initial Super Admin has already been configured. Please sign in normally.',
      });
      return;
    }

    const { fullName, email, password } = req.body ?? {};
    if (!fullName || !email || !password) {
      res.status(400).json({ error: 'Full name, email, and password are required.' });
      return;
    }
    if (String(password).length < 8) {
      res.status(400).json({ error: 'Super Admin password must be at least 8 characters.' });
      return;
    }

    const safeAccount = await db.bootstrapSuperAdmin({
      FullName: String(fullName),
      Email: String(email),
      Password: String(password),
    });

    await db.recordLogin(safeAccount.AccountID);
    const token = signAuthToken({
      accountId: safeAccount.AccountID,
      companyId: null,
      role: 'Super Admin',
      email: safeAccount.Email,
      fullName: safeAccount.FullName,
    });

    await db.logActivity({
      companyId: null,
      module: 'Auth',
      actionType: 'LOGIN',
      performedBy: `${safeAccount.FullName} (Super Admin)`,
      entityReference: safeAccount.Email,
      summary: 'Initial Platform Super Admin provisioned and signed in',
    });

    const companies = await db.getCompanies();
    res.status(201).json({
      token,
      user: safeAccount,
      companies,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Bootstrap setup failed.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const account = await db.findAccountByEmail(String(email));
    if (!account || !verifyPassword(String(password), account.PasswordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!account.IsActive) {
      res.status(403).json({ error: 'This user account has been deactivated.' });
      return;
    }

    if (account.Role !== 'Super Admin') {
      const company = account.CompanyID ? await db.getCompanyById(account.CompanyID) : undefined;
      if (!company || company.Status !== 'Active') {
        res.status(403).json({
          error: 'Your organization is currently suspended. Please contact the platform administrator.',
        });
        return;
      }
    }

    await db.recordLogin(account.AccountID);
    const safeAccount = await db.toSafeAccount(account);
    const token = signAuthToken({
      accountId: account.AccountID,
      companyId: account.CompanyID,
      role: account.Role,
      email: account.Email,
      fullName: account.FullName,
    });

    await db.logActivity({
      companyId: account.CompanyID,
      module: 'Auth',
      actionType: 'LOGIN',
      performedBy: `${account.FullName} (${account.Role})`,
      entityReference: account.Email,
      summary: `${account.FullName} signed in as ${account.Role}`,
    });

    const companies =
      account.Role === 'Super Admin'
        ? await db.getCompanies()
        : account.CompanyID
        ? [await db.getCompanyById(account.CompanyID)].filter(
            (c): c is NonNullable<typeof c> => Boolean(c)
          )
        : [];

    res.json({
      token,
      user: safeAccount,
      companies,
    });
  } catch {
    res.status(500).json({ error: 'Authentication failed due to a server error.' });
  }
});

router.post('/logout', authenticateJWT, async (req, res) => {
  if (req.auth) {
    await db.logActivity({
      companyId: req.auth.activeCompanyId ?? req.auth.companyId,
      module: 'Auth',
      actionType: 'LOGOUT',
      performedBy: formatPerformer(req.auth),
      entityReference: req.auth.email,
      summary: `${req.auth.fullName} signed out of AssetCore ITAM`,
    });
  }
  res.json({ success: true });
});

router.post('/switch-company', authenticateJWT, requireRoles('Super Admin'), async (req, res) => {
  const { targetCompanyId } = req.body ?? {};
  const performer = formatPerformer(req.auth!);

  if (targetCompanyId === null || targetCompanyId === 'ALL' || targetCompanyId === undefined) {
    await db.logActivity({
      companyId: null,
      module: 'Companies',
      actionType: 'UPDATE',
      performedBy: performer,
      entityReference: 'ALL_COMPANIES',
      summary: 'Super Admin switched workspace scope to All Companies (Global Overview)',
    });
    res.json({ activeCompanyId: null, companyName: 'All Companies (Global Overview)' });
    return;
  }

  const id = Number(targetCompanyId);
  const company = await db.getCompanyById(id);
  if (!company) {
    res.status(404).json({ error: 'Target company not found.' });
    return;
  }

  await db.logActivity({
    companyId: company.CompanyID,
    module: 'Companies',
    actionType: 'UPDATE',
    performedBy: performer,
    entityReference: company.CompanyCode,
    summary: `Super Admin switched workspace context into ${company.CompanyName} (${company.CompanyCode})`,
  });

  res.json({ activeCompanyId: company.CompanyID, companyName: company.CompanyName });
});

router.get('/me', authenticateJWT, async (req, res) => {
  const account = await db.findAccountById(req.auth!.accountId);
  if (!account) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }
  const companies =
    account.Role === 'Super Admin'
      ? await db.getCompanies()
      : account.CompanyID
      ? [await db.getCompanyById(account.CompanyID)].filter(
          (c): c is NonNullable<typeof c> => Boolean(c)
        )
      : [];
  res.json({
    user: await db.toSafeAccount(account),
    companies,
    persistenceMode: db.getPersistenceMode(),
  });
});

export default router;

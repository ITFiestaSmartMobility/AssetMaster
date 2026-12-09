import type { NextFunction, Request, Response } from 'express';
import { db } from '../db.ts';
import { verifyAuthToken } from '../security.ts';
import type { AuthenticatedContext } from '../types.ts';
import type { Role } from '../../src/types/itam.ts';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
    }
  }
}

export async function authenticateJWT(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    const payload = verifyAuthToken(token);
    const account = await db.findAccountById(payload.accountId);
    if (!account || !account.IsActive) {
      res.status(401).json({ error: 'Account is inactive or no longer exists.' });
      return;
    }

    if (account.Role !== 'Super Admin') {
      if (!account.CompanyID) {
        res.status(403).json({ error: 'Tenant account missing company assignment.' });
        return;
      }
      const company = await db.getCompanyById(account.CompanyID);
      if (!company || company.Status !== 'Active') {
        res.status(403).json({
          error: 'Your organization workspace is currently suspended. Contact platform support.',
        });
        return;
      }
    }

    let activeCompanyId: number | null = account.CompanyID;
    if (account.Role === 'Super Admin') {
      const scopeHeader = req.headers['x-company-scope'];
      const rawScope = Array.isArray(scopeHeader) ? scopeHeader[0] : scopeHeader;
      if (!rawScope || rawScope === 'ALL') {
        activeCompanyId = null;
      } else {
        const parsed = Number(rawScope);
        if (!Number.isInteger(parsed) || parsed <= 0) {
          res.status(400).json({ error: 'Invalid X-Company-Scope header.' });
          return;
        }
        const targetCompany = await db.getCompanyById(parsed);
        if (!targetCompany) {
          res.status(404).json({ error: 'Target tenant company not found.' });
          return;
        }
        activeCompanyId = parsed;
      }
    }

    req.auth = {
      accountId: account.AccountID,
      companyId: account.CompanyID,
      role: account.Role,
      email: account.Email,
      fullName: account.FullName,
      activeCompanyId,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid token.' });
  }
}

export function requireRoles(...allowedRoles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        error: `Access denied. Role "${req.auth.role}" does not have permission for this action.`,
      });
      return;
    }
    next();
  };
}

export async function resolveTargetCompanyForCreate(req: Request): Promise<number> {
  if (!req.auth) {
    throw new Error('Authentication required.');
  }
  if (req.auth.role !== 'Super Admin') {
    if (!req.auth.companyId) throw new Error('Missing company context.');
    return req.auth.companyId;
  }
  if (req.auth.activeCompanyId !== null) {
    return req.auth.activeCompanyId;
  }
  const bodyCompanyId = Number(req.body?.CompanyID);
  if (Number.isInteger(bodyCompanyId) && bodyCompanyId > 0) {
    const exists = await db.getCompanyById(bodyCompanyId);
    if (!exists) throw new Error('Selected CompanyID does not exist.');
    return bodyCompanyId;
  }
  throw new Error('Please select or create a Company workspace before creating tenant records.');
}

export function formatPerformer(auth: AuthenticatedContext): string {
  return `${auth.fullName} (${auth.role})`;
}

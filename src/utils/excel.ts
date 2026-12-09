import * as XLSX from 'xlsx';
import { api } from '../services/api.ts';
import type { ActivityModule } from '../types/itam.ts';

export async function exportToExcel<T extends Record<string, unknown>>(params: {
  rows: T[];
  sheetName: string;
  fileName: string;
  module: ActivityModule;
  entityReference: string;
  summary: string;
}): Promise<void> {
  const worksheet = XLSX.utils.json_to_sheet(params.rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, params.sheetName.slice(0, 31));
  const safeFile = params.fileName.endsWith('.xlsx')
    ? params.fileName
    : `${params.fileName}.xlsx`;
  XLSX.writeFile(workbook, safeFile);

  // Record export in centralized Activity Log
  try {
    await api.post('/api/activity-logs/export', {
      module: params.module,
      entityReference: params.entityReference,
      summary: params.summary,
    });
  } catch {
    // Non-blocking audit log notification
  }
}

export interface ParsedAssetImportRow {
  AssetTag: string;
  Category: string;
  Brand: string;
  Model: string;
  SerialNumber: string;
  PurchaseDate?: string;
  PurchasePrice?: number;
  WarrantyExpiry?: string;
  CPU?: string;
  RAM?: string;
  Storage?: string;
  IMEI?: string;
  OS?: string;
}

export async function parseAssetsExcelFile(file: File): Promise<ParsedAssetImportRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];
  const sheet = workbook.Sheets[firstSheet];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  return rawRows
    .map((r) => ({
      AssetTag: String(r.AssetTag ?? r['Asset Tag'] ?? '').trim(),
      Category: String(r.Category ?? '').trim(),
      Brand: String(r.Brand ?? '').trim(),
      Model: String(r.Model ?? '').trim(),
      SerialNumber: String(r.SerialNumber ?? r['Serial Number'] ?? '').trim(),
      PurchaseDate: String(r.PurchaseDate ?? r['Purchase Date'] ?? '').trim() || undefined,
      PurchasePrice: Number(r.PurchasePrice ?? r['Purchase Price'] ?? 0) || 0,
      WarrantyExpiry: String(r.WarrantyExpiry ?? r['Warranty Expiry'] ?? '').trim() || undefined,
      CPU: String(r.CPU ?? '').trim() || undefined,
      RAM: String(r.RAM ?? '').trim() || undefined,
      Storage: String(r.Storage ?? '').trim() || undefined,
      IMEI: String(r.IMEI ?? '').trim() || undefined,
      OS: String(r.OS ?? '').trim() || undefined,
    }))
    .filter((r) => r.AssetTag || r.SerialNumber || r.Model);
}

export function downloadAssetImportTemplate(): void {
  const sampleRows = [
    {
      AssetTag: 'NEW-LTP-901',
      Category: 'Laptop',
      Brand: 'Dell',
      Model: 'Latitude 5450',
      SerialNumber: 'SN-IMPORT-901',
      PurchaseDate: '2026-11-01',
      PurchasePrice: 98500,
      WarrantyExpiry: '2029-11-01',
      CPU: 'Intel Core Ultra 5',
      RAM: '16 GB',
      Storage: '512 GB SSD',
      IMEI: '',
      OS: 'Windows 11 Pro',
    },
    {
      AssetTag: 'NEW-DNG-902',
      Category: 'Dongle',
      Brand: 'Airtel',
      Model: '5G Pocket MiFi',
      SerialNumber: 'SN-IMPORT-902',
      PurchaseDate: '2026-11-01',
      PurchasePrice: 4500,
      WarrantyExpiry: '2027-11-01',
      CPU: '',
      RAM: '',
      Storage: '',
      IMEI: '864219000012345',
      OS: '',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'AssetImportTemplate');
  XLSX.writeFile(wb, 'AssetCore_Bulk_Import_Template.xlsx');
}

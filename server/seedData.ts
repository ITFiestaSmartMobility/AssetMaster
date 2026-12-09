import type { ItamDataStore } from './types.ts';

export const DEFAULT_CATEGORIES = [
  { name: 'Laptop', description: 'Portable business & engineering notebooks' },
  { name: 'Desktop', description: 'Workstations, towers, and mini PCs' },
  { name: 'Tablet', description: 'Field inspection & executive tablets' },
  { name: 'Smartphone', description: 'Enterprise Android & iOS smartphones' },
  { name: 'Normal Phone', description: 'Basic GSM feature phones for site ops' },
  { name: 'Dongle', description: '4G/5G USB modems and portable Wi-Fi hotspots' },
];

export function createEmptyStore(): ItamDataStore {
  return {
    nextIds: {
      company: 1,
      account: 1,
      category: 1,
      asset: 1,
      allocation: 1,
      maintenance: 1,
      vendor: 1,
      po: 1,
      user: 1,
      site: 1,
      log: 1,
    },
    companies: [],
    accounts: [],
    categories: [],
    vendors: [],
    purchaseOrders: [],
    users: [],
    sites: [],
    assets: [],
    allocationHistory: [],
    maintenanceLogs: [],
    activityLogs: [],
  };
}

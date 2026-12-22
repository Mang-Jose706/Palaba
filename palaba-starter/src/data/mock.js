// Starting data for a brand-new shop: no customers, orders, staff or riders.
// The first person to sign up becomes the owner (src/api/staff.js signUp).
// The API layer (src/api/) copies this into localStorage on first load;
// components never import it directly. Sample data for tests lives in
// src/test/sampleData.js.

export const settings = {
  // Shop details: filled in by the owner in Settings.
  shopName: '',
  shopPhone: '',
  shopAddress: '',
  // E-wallet / bank details sent in the amount text (GCash, Maya, bank).
  ebankInfo: '',
  // the owner can change them in Settings.
  prices: {
    wash_dry: 140,
    wash_dry_fold: 175,
  },
  // Bulky items: priced per piece, each takes a whole washing session.
  bulkyItems: [
    { id: 'comforter', label: 'Comforter', price: 150 },
    { id: 'blanket', label: 'Blanket', price: 100 },
    { id: 'curtains', label: 'Curtains (set)', price: 120 },
  ],
  // Percent off the laundry and bulky items. 0 = off. Loyalty: after this many finished orders.
  discounts: { student: 10, senior: 20, pwd: 20, loyaltyPercent: 0, loyaltyAfterOrders: 10 },
  pickupFee: 50,
  deliveryFee: 50,
  rushFee: 50,
  // Laundry slots: washing sessions the shop can do in a day (0 = no limit).
  dailySessions: 30,
  // Temporary slot: extra load a full day can take, held on the next day (0 = none).
  tempSlots: 5,
  unclaimedAfterDays: 3,
}

export const mockData = { settings, customers: [], staff: [], riders: [], orders: [], supplies: [], supplyLog: [], machines: [], machineLog: [], expenses: [] }

export default mockData

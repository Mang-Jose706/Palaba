// Single entry point for the API: `import { listOrders } from '../api'`.
//
// Two ways to run, same functions:
//   VITE_API_MODE=server  → http.js: the Express + MySQL back end (server/)
//   otherwise             → the browser-only mock (data in localStorage);
//                           the tests and the server itself use this one
import * as http from './http.js'
import * as orders from './orders.js'
import * as customers from './customers.js'
import * as staff from './staff.js'
import * as settings from './settings.js'
import * as reports from './reports.js'
import * as rider from './rider.js'
import * as sms from './sms.js'
import * as collections from './collections.js'
import * as inventory from './inventory.js'
import * as finance from './finance.js'
import * as store from './store.js'

// Pure helpers (labels, text previews, tracking links) come from these in both modes.
export * from './orders.js'
export * from './customers.js'
export * from './staff.js'
export * from './settings.js'
export * from './reports.js'
export * from './rider.js'
export * from './sms.js'
export * from './collections.js'
export * from './inventory.js'
export * from './finance.js'

export const SERVER_MODE = import.meta.env?.VITE_API_MODE === 'server'

const local = {
  // Online payment needs the server (PayMongo keys live there).
  payOnline: async () => {
    throw new Error('Online payment needs the Palaba server.')
  },
  ...orders, ...customers, ...staff, ...settings, ...reports, ...rider, ...sms, ...collections, ...inventory, ...finance, subscribe: store.subscribe, resetData: store.resetData }
const pick = (name) => (SERVER_MODE ? http[name] : local[name])

export const subscribe = pick('subscribe')
export const resetData = pick('resetData')
export const signIn = pick('signIn')
export const signOut = pick('signOut')
export const getCurrentUser = pick('getCurrentUser')
export const signUp = pick('signUp')
export const getSetupState = pick('getSetupState')
export const requestPasswordReset = pick('requestPasswordReset')
export const resetPasswordWithCode = pick('resetPasswordWithCode')
export const getOrderByTrackingCode = pick('getOrderByTrackingCode')
export const findTrackingCode = pick('findTrackingCode')
export const getShopContact = pick('getShopContact')
export const payOnline = pick('payOnline')
export const listOrders = pick('listOrders')
export const getOrder = pick('getOrder')
export const createOrder = pick('createOrder')
export const changeStatus = pick('changeStatus')
export const startWashing = pick('startWashing')
export const markReady = pick('markReady')
export const sendOutForDelivery = pick('sendOutForDelivery')
export const markClaimed = pick('markClaimed')
export const markDelivered = pick('markDelivered')
export const markPickedUp = pick('markPickedUp')
export const cancelOrder = pick('cancelOrder')
export const undoLastStatus = pick('undoLastStatus')
export const undoPayment = pick('undoPayment')
export const recordPayment = pick('recordPayment')
export const weighOrder = pick('weighOrder')
export const updateOrder = pick('updateOrder')
export const setClothes = pick('setClothes')
export const editOrder = pick('editOrder')
export const getDashboardSummary = pick('getDashboardSummary')
export const getAttention = pick('getAttention')
export const dismissAttention = pick('dismissAttention')
export const getSlots = pick('getSlots')
export const listCustomers = pick('listCustomers')
export const getCustomer = pick('getCustomer')
export const findCustomerByMobile = pick('findCustomerByMobile')
export const createCustomer = pick('createCustomer')
export const updateCustomer = pick('updateCustomer')
export const deleteCustomer = pick('deleteCustomer')
export const getSettings = pick('getSettings')
export const updateSettings = pick('updateSettings')
export const previewOrderText = pick('previewOrderText')
export const listStaff = pick('listStaff')
export const listRiders = pick('listRiders')
export const addUser = pick('addUser')
export const updateUser = pick('updateUser')
export const setUserActive = pick('setUserActive')
export const deleteUser = pick('deleteUser')
export const getReport = pick('getReport')
export const resendOrderText = pick('resendOrderText')
export const getRiderDay = pick('getRiderDay')
export const getRiderTrip = pick('getRiderTrip')
export const logRiderCall = pick('logRiderCall')
export const completePickup = pick('completePickup')
export const dropOffAtShop = pick('dropOffAtShop')
export const pinCustomerLocation = pick('pinCustomerLocation')
export const pinLocationByTrackingCode = pick('pinLocationByTrackingCode')
export const setCustomerPin = pick('setCustomerPin')
export const completeDelivery = pick('completeDelivery')
export const reportTripProblem = pick('reportTripProblem')
export const listSupplies = pick('listSupplies')
export const addSupply = pick('addSupply')
export const updateSupply = pick('updateSupply')
export const adjustStock = pick('adjustStock')
export const deleteSupply = pick('deleteSupply')
export const listSupplyLog = pick('listSupplyLog')
export const listMachines = pick('listMachines')
export const addMachine = pick('addMachine')
export const updateMachine = pick('updateMachine')
export const setMachineStatus = pick('setMachineStatus')
export const deleteMachine = pick('deleteMachine')
export const listMachineLog = pick('listMachineLog')
export const getInventorySummary = pick('getInventorySummary')
export const getProfitReport = pick('getProfitReport')
export const listExpenses = pick('listExpenses')
export const addExpense = pick('addExpense')
export const deleteExpense = pick('deleteExpense')

const express = require('express');
const mongoose = require('mongoose');
const Admin = require('../Models/adminModel');
const StaffRole = require('../Models/staffRoleModel');
const requireAdmin = require('../middleware/requireAdmin');

const router = express.Router();
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
async function prepareStaffAccountIndex() {
  // Older versions enforced a single admin through singletonKey_1. Remove that legacy index once so multiple staff logins can be created.
  const indexes = await Admin.collection.indexes();
  const legacy = indexes.find(index => index.name === 'singletonKey_1');
  if (legacy) await Admin.collection.dropIndex('singletonKey_1');
}

const PERMISSIONS = [
  'dashboard.view','cars.view','cars.create','cars.edit','cars.delete',
  'bookings.view','bookings.manage','customers.view','payments.view','payments.manage',
  'pricing.manage','agents.view','agents.manage','drivers.view','drivers.manage',
  'taxi.view','taxi.manage','lenders.view','lenders.manage','payouts.manage','reports.view','locations.view','access.manage'
];

router.get('/roles', requireAdmin, asyncRoute(async (req,res) => {
  if (!(await StaffRole.exists({}))) {
    const defaults = [
      {name:'Manager',key:'manager',description:'Bookings, customers, fleet and lender operations.',permissions:['dashboard.view','cars.view','bookings.view','bookings.manage','customers.view','payments.view','lenders.view','lenders.manage','payouts.manage','reports.view','taxi.view']},
      {name:'Booking Staff',key:'booking-staff',description:'Create and manage customer bookings.',permissions:['dashboard.view','cars.view','bookings.view','bookings.manage','customers.view']},
      {name:'Fleet Manager',key:'fleet-manager',description:'Manage vehicles, owner verification and fleet availability.',permissions:['dashboard.view','cars.view','cars.create','cars.edit','cars.delete','lenders.view','lenders.manage','bookings.view']},
      {name:'Accountant',key:'accountant',description:'View payments and manage payment and lender payout records.',permissions:['dashboard.view','bookings.view','payments.view','payments.manage','payouts.manage','reports.view']},
      {name:'Agent Manager',key:'agent-manager',description:'Manage agent operations and commissions.',permissions:['dashboard.view','agents.view','agents.manage','bookings.view','reports.view']},
      {name:'Driver Manager',key:'driver-manager',description:'Manage drivers, assignments and taxi operations.',permissions:['dashboard.view','drivers.view','drivers.manage','taxi.view','taxi.manage']}
    ];
    await StaffRole.insertMany(defaults.map(r=>({...r,isSystem:true})));
  }
  const roles = await StaffRole.find().sort({ isSystem: -1, name: 1 }).lean();
  res.json({ roles, permissions: PERMISSIONS });
}));
router.post('/roles', requireAdmin, asyncRoute(async (req,res) => {
  const name = String(req.body.name || '').trim();
  const key = String(req.body.key || name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')).trim();
  const description = String(req.body.description || '').trim();
  const permissions = Array.isArray(req.body.permissions) ? [...new Set(['dashboard.view', ...req.body.permissions.filter(p=>PERMISSIONS.includes(p))])] : ['dashboard.view'];
  if (name.length < 2 || !/^[a-z0-9_-]{2,60}$/.test(key)) return res.status(400).json({error:'Enter a valid role name and role key.'});
  const role = await StaffRole.create({name,key,description,permissions});
  res.status(201).json({message:'Custom role created.',role});
}));
router.patch('/roles/:id', requireAdmin, asyncRoute(async (req,res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({error:'Invalid role ID.'});
  const role = await StaffRole.findById(req.params.id);
  if (!role) return res.status(404).json({error:'Role not found.'});
  
  if (req.body.name !== undefined) role.name = String(req.body.name).trim();
  if (req.body.description !== undefined) role.description = String(req.body.description).trim();
  if (req.body.permissions !== undefined) {
    if (!Array.isArray(req.body.permissions)) return res.status(400).json({error:'Permissions must be a list.'});
    role.permissions = [...new Set(['dashboard.view', ...req.body.permissions.filter(p=>PERMISSIONS.includes(p))])];
  }
  await role.save();
  res.json({message:'Role updated.',role});
}));
router.delete('/roles/:id', requireAdmin, asyncRoute(async (req,res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({error:'Invalid role ID.'});
  const assigned = await Admin.countDocuments({roleId:req.params.id});
  if (assigned) return res.status(409).json({error:'This role is assigned to active staff. Reassign them before deleting it.'});
  const role = await StaffRole.findOneAndDelete({_id:req.params.id,isSystem:false});
  if (!role) return res.status(404).json({error:'Custom role not found.'});
  res.json({message:'Role deleted.'});
}));
router.get('/staff', requireAdmin, asyncRoute(async (req,res) => {
  const staff = await Admin.find({superAdmin:false}).select('fullName email active roleId createdAt').populate('roleId','name key').sort({createdAt:-1}).lean();
  res.json({staff});
}));
router.post('/staff', requireAdmin, asyncRoute(async (req,res) => {
  const fullName=String(req.body.fullName||'').trim(), email=String(req.body.email||'').trim().toLowerCase(), password=String(req.body.password||'');
  if (!fullName || !email || email.length>254 || /\s/.test(email) || password.length<12) return res.status(400).json({error:'Enter a name, username (email format is optional) and password of at least 12 characters.'});
  if (!mongoose.isValidObjectId(req.body.roleId)) return res.status(400).json({error:'Select a valid staff role.'});
  const role=await StaffRole.findOne({_id:req.body.roleId,active:true});
  if (!role) return res.status(400).json({error:'Selected role is unavailable.'});
  await prepareStaffAccountIndex();
  const staff=await Admin.create({fullName,email,password,roleId:role._id,superAdmin:false});
  res.status(201).json({message:'Staff account created.',staff:{_id:staff._id,fullName,email,active:staff.active,roleId:role._id}});
}));
router.patch('/staff/:id', requireAdmin, asyncRoute(async (req,res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({error:'Invalid staff ID.'});
  const staff=await Admin.findOne({_id:req.params.id,superAdmin:false});
  if (!staff) return res.status(404).json({error:'Staff account not found.'});
  if (req.body.roleId !== undefined) {
    if (!mongoose.isValidObjectId(req.body.roleId)) return res.status(400).json({error:'Invalid role ID.'});
    const role=await StaffRole.findOne({_id:req.body.roleId,active:true});
    if (!role) return res.status(400).json({error:'Selected role is unavailable.'});
    staff.roleId=role._id;
  }
  if (req.body.active !== undefined) {
    if (typeof req.body.active !== 'boolean') return res.status(400).json({error:'Account active must be true or false.'});
    staff.active=req.body.active;
  }
  await staff.save();
  res.json({message:'Staff account updated.',staff:{_id:staff._id,fullName:staff.fullName,email:staff.email,active:staff.active,roleId:staff.roleId}});
}));
module.exports=router;

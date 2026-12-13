const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const Agent = require('../Models/agentModel');
const Booking = require('../Models/bookingModel');
const Car = require('../Models/carModel');
const Commission = require('../Models/commissionModel');
const requireAdmin = require('../middleware/requireAdmin');
const requireAgent = require('../middleware/requireAgent');
const createBookingWithoutOverlap = require('../services/createBookingWithoutOverlap');
const loginRateLimit = require('../middleware/loginRateLimit');
const router = express.Router();
const asyncRoute = fn => (req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);

function establishAgentSession(req, agent) {
  return new Promise((resolve,reject)=>req.session.regenerate(err=>{
    if(err) return reject(err);
    req.session.role='agent'; req.session.agentId=agent._id.toString();
    req.session.agentCode=agent.agentId; req.session.agentName=agent.fullName; req.session.agentEmail=agent.email;
    req.session.save(saveErr=>saveErr?reject(saveErr):resolve());
  }));
}

router.post('/login', loginRateLimit, asyncRoute(async(req,res)=>{
  const email=String(req.body.email||'').trim().toLowerCase();
  const password=String(req.body.password||'');
  if(!email||!password) return res.status(400).json({error:'Email and password are required.'});
  const agent=await Agent.findOne({email}).select('+password');
  if(!agent||!agent.active||!(await agent.verifyPassword(password))) return res.status(401).json({error:'Invalid credentials or inactive account.'});
  await establishAgentSession(req,agent);
  res.json({message:'Signed in.',agent:{agentId:agent.agentId,fullName:agent.fullName,email:agent.email}});
}));

router.post('/logout',(req,res,next)=>{
  if(!req.session||req.session.role!=='agent') return res.status(401).json({error:'Agent sign-in required.'});
  req.session.destroy(err=>{if(err)return next(err);res.clearCookie('rentacar.sid');res.json({message:'Signed out.'});});
});

router.post('/admin',requireAdmin,asyncRoute(async(req,res)=>{
  const fullName=String(req.body.fullName||'').trim();
  const email=String(req.body.email||'').trim().toLowerCase();
  const password=String(req.body.password||'');
  const commissionType=req.body.commissionType||'percentage';
  const commissionValue=Number(req.body.commissionValue);
  if(!fullName||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8) return res.status(400).json({error:'Valid name/email and a password of at least 8 characters are required.'});
  if(!['percentage','fixed'].includes(commissionType)||!Number.isFinite(commissionValue)||commissionValue<0||(commissionType==='percentage'&&commissionValue>100)) return res.status(400).json({error:'Invalid commission rule.'});
  const agent=await Agent.create({fullName,email,password,phone:String(req.body.phone||''),commissionType,commissionValue});
  res.status(201).json({message:'Agent account created.',agent:{agentId:agent.agentId,fullName,email,commissionType,commissionValue,active:agent.active}});
}));

router.get('/admin',requireAdmin,asyncRoute(async(req,res)=>{
 const agents=await Agent.find().select('-password').sort({createdAt:-1}).lean();
 const totals=await Commission.aggregate([{$group:{_id:'$agent',earned:{$sum:'$amount'},pending:{$sum:{$cond:[{$eq:['$status','pending']},'$amount',0]}},paid:{$sum:{$cond:[{$eq:['$status','paid']},'$amount',0]}}}}]);
 res.json({agents:agents.map(a=>({...a,commissionSummary:totals.find(t=>String(t._id)===String(a._id))||{earned:0,pending:0,paid:0}}))});
}));

router.patch('/admin/:id',requireAdmin,asyncRoute(async(req,res)=>{
 if(!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({error:'Invalid agent ID.'});
 const agent=await Agent.findById(req.params.id);
 if(!agent)return res.status(404).json({error:'Agent not found.'});
 if(req.body.active!==undefined) {
  if(typeof req.body.active!=='boolean')return res.status(400).json({error:'Active must be a boolean value.'});
  agent.active=req.body.active;
 }
 if(req.body.commissionType!==undefined) {
  if(!['percentage','fixed'].includes(req.body.commissionType))return res.status(400).json({error:'Invalid commission type.'});
  agent.commissionType=req.body.commissionType;
 }
 if(req.body.commissionValue!==undefined) {
  const value=Number(req.body.commissionValue);
  if(!Number.isFinite(value)||value<0||value>1000000||(agent.commissionType==='percentage'&&value>100))return res.status(400).json({error:'Invalid commission value for the selected commission type.'});
  agent.commissionValue=value;
 }
 await agent.save();
 res.json({agent:await Agent.findById(agent._id).select('-password')});
}));

router.get('/me',requireAgent,asyncRoute(async(req,res)=>{
 const agent=await Agent.findById(req.session.agentId).select('-password').lean();
 if(!agent||!agent.active)return res.status(403).json({error:'Agent account is inactive.'});
 const [bookings,commissions]=await Promise.all([
  Booking.find({agent:agent._id}).populate('car','name brand model').sort({createdAt:-1}).lean(),
  Commission.find({agent:agent._id}).sort({createdAt:-1}).lean()
 ]);
 res.json({agent,bookings,commissions});
}));

router.post('/bookings',requireAgent,asyncRoute(async(req,res)=>{
 const agent=await Agent.findById(req.session.agentId);
 if(!agent||!agent.active)return res.status(403).json({error:'Agent account is inactive.'});
 const {carId,customerName,customerEmail,customerPhone,pickupLocation,dropoffLocation,pickupAt,dropoffAt,plan}=req.body;
 const required=[carId,customerName,customerEmail,customerPhone,pickupLocation,dropoffLocation,pickupAt,dropoffAt];
 if(!required.every(v=>typeof v==='string'&&v.trim()))return res.status(400).json({error:'Complete all customer, vehicle and rental details.'});
 const normalizedEmail=customerEmail.trim().toLowerCase();
 if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalizedEmail)||normalizedEmail.length>254)return res.status(400).json({error:'Enter a valid customer email address so the customer can claim this booking.'});
 if(customerName.trim().length>120||customerPhone.trim().length>40||pickupLocation.trim().length>200||dropoffLocation.trim().length>200)return res.status(400).json({error:'Customer name, phone or pickup/drop-off details exceed the allowed length.'});
 if(!mongoose.isValidObjectId(carId))return res.status(400).json({error:'Invalid vehicle.'});
 const start=new Date(pickupAt),end=new Date(dropoffAt);
 if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||start<new Date()||end<=start)return res.status(400).json({error:'Choose a future pickup and a later return.'});
 const car=await Car.findOne({_id:carId,available:true,$or:[{approvalStatus:'approved'},{approvalStatus:{$exists:false}}]});
 if(!car)return res.status(404).json({error:'Vehicle is not available.'});
 const days=Math.max(1,Math.ceil((end-start)/86400000));
 const validPlan=['daily','weekly','monthly'].includes(plan)?plan:'daily';
 const RentalPlan=require('../Models/rentalPlanModel');
 const configuredPlan=await RentalPlan.findOne({code:validPlan,active:true}).lean();
 const durationDays=configuredPlan?configuredPlan.durationDays:(validPlan==='weekly'?7:validPlan==='monthly'?30:1);
 const discountPercent=configuredPlan?configuredPlan.discountPercent:0;
 const totalPrice=Math.ceil(days/durationDays)*durationDays*car.dailyRate*(1-discountPercent/100);
 const customerClaimToken=crypto.randomBytes(32).toString('hex');
 const customerClaimTokenHash=crypto.createHash('sha256').update(customerClaimToken).digest('hex');
 let booking;
 try {
  booking=await createBookingWithoutOverlap(car._id,start,end,{agent:agent._id,agentIdSnapshot:agent.agentId,lender:car.owner||null,lenderApprovalStatus:car.owner?'pending':'not_required',customerClaimTokenHash,rentalPlan:validPlan,customerName:customerName.trim(),customerEmail:normalizedEmail,customerPhone:customerPhone.trim(),pickupLocation:pickupLocation.trim(),dropoffLocation:dropoffLocation.trim(),totalPrice});
 } catch(error) {
  if(error.code==='BOOKING_CONFLICT')return res.status(409).json({error:error.message});
  if(error.code==='VEHICLE_UNAVAILABLE')return res.status(404).json({error:error.message});
  throw error;
 }
 res.status(201).json({message:'Booking submitted for admin approval. Give the customer claim code securely so they can link this booking to their account.',booking,customerClaimToken});
}));

router.get('/commissions',requireAgent,asyncRoute(async(req,res)=>{
 const commissions=await Commission.find({agent:req.session.agentId}).populate('booking','customerName totalPrice currency status').sort({createdAt:-1}).lean();
 res.json({commissions});
}));

router.get('/admin/commissions',requireAdmin,asyncRoute(async(req,res)=>{
 const commissions=await Commission.find().populate('agent','agentId fullName').populate('booking','customerName totalPrice currency status').sort({createdAt:-1}).lean();
 res.json({commissions});
}));

router.patch('/admin/commissions/:id/status',requireAdmin,asyncRoute(async(req,res)=>{
 if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid commission ID.'});
 const status=req.body.status;
 if(!['approved','paid','reversed'].includes(status))return res.status(400).json({error:'Status must be approved, paid or reversed.'});
 const session=await mongoose.startSession();
 let commission;
 try{
  await session.withTransaction(async()=>{
   commission=await Commission.findById(req.params.id).session(session);
   if(!commission){const error=new Error('Commission not found.');error.code='COMMISSION_NOT_FOUND';throw error;}
   const fromStatus=commission.status;
   const allowed=(fromStatus==='pending'&&['approved','reversed'].includes(status))||(fromStatus==='approved'&&['paid','reversed'].includes(status));
   if(!allowed){const error=new Error('Invalid commission transition. Paid commissions cannot be reversed here; record a separate adjustment/refund workflow.');error.code='INVALID_COMMISSION_TRANSITION';throw error;}
   if(['approved','paid'].includes(status)){
    const booking=await Booking.findById(commission.booking).session(session);
    if(!booking||booking.status!=='completed'||booking.paymentStatus!=='paid'||booking.amountPaid+0.001<booking.totalPrice){
     const error=new Error('Commission cannot be approved or paid until the booking is completed and fully paid.');error.code='COMMISSION_NOT_EARNED';throw error;
    }
   }
   commission.status=status;
   if(status==='paid')commission.paidAt=new Date();
   await commission.save({session});
   await require('../Models/commissionEventModel').create([{
    commission:commission._id,fromStatus,toStatus:status,
    actorAdmin:req.session.adminId||null,
    note:String(req.body.note||'').trim().slice(0,500)
   }],{session});
  });
 }catch(error){
  if(error.code==='COMMISSION_NOT_FOUND')return res.status(404).json({error:error.message});
  if(['INVALID_COMMISSION_TRANSITION','COMMISSION_NOT_EARNED'].includes(error.code))return res.status(409).json({error:error.message});
  throw error;
 }finally{await session.endSession();}
 res.json({commission});
}));

module.exports=router;

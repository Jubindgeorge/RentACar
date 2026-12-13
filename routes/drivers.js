const express = require('express');
const mongoose = require('mongoose');
const Driver = require('../Models/driverModel');
const TaxiRide = require('../Models/taxiRideModel');
const requireDriver = require('../middleware/requireDriver');
const requireAdmin = require('../middleware/requireAdmin');
const loginRateLimit = require('../middleware/loginRateLimit');
const router = express.Router();
const asyncRoute = fn => (req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);

router.post('/login', loginRateLimit, asyncRoute(async (req,res) => {
  const email=String(req.body.email||'').trim().toLowerCase();
  const password=String(req.body.password||'');
  const driver=await Driver.findOne({email,active:true}).select('+password');
  if(!driver||!(await driver.verifyPassword(password))) return res.status(401).json({error:'Invalid credentials or inactive driver account.'});
  await new Promise((resolve,reject)=>req.session.regenerate(error=>error?reject(error):resolve()));
  req.session.role='driver'; req.session.driverId=driver._id.toString(); req.session.driverName=driver.fullName; req.session.driverEmail=driver.email;
  await new Promise((resolve,reject)=>req.session.save(error=>error?reject(error):resolve()));
  res.json({message:'Signed in.',driver:{driverId:driver.driverId,fullName:driver.fullName,email:driver.email}});
}));
router.post('/logout',(req,res,next)=>{
  if(!req.session||req.session.role!=='driver')return res.status(401).json({error:'Driver sign-in required.'});
  req.session.destroy(error=>{if(error)return next(error);res.clearCookie('rentacar.sid');res.json({message:'Signed out.'});});
});
router.get('/me',requireDriver,asyncRoute(async(req,res)=>{
  const driver=await Driver.findById(req.session.driverId).select('-password').lean();
  if(!driver||!driver.active)return res.status(403).json({error:'Driver account is inactive.'});
  const rides=await TaxiRide.find({driver:driver._id}).sort({scheduledAt:1}).lean();
  res.json({driver,rides});
}));
router.patch('/rides/:id/status',requireDriver,asyncRoute(async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid ride ID.'});
  const allowed=['on_trip','completed'];
  if(!allowed.includes(req.body.status))return res.status(400).json({error:'Invalid driver trip status.'});
  const updatedRide=await TaxiRide.findOneAndUpdate(
    {_id:req.params.id,driver:req.session.driverId,status:req.body.status==='on_trip'?'driver_assigned':'on_trip'},
    {$set:{status:req.body.status}},
    {returnDocument: 'after',runValidators:true}
  );
  if(!updatedRide){
    const assignedRide=await TaxiRide.findOne({_id:req.params.id,driver:req.session.driverId}).select('status').lean();
    if(!assignedRide)return res.status(404).json({error:'Assigned ride not found.'});
    return res.status(409).json({error:'Trip status transition is not allowed or the ride was updated by another operator.'});
  }
  res.json({ride:updatedRide});
}));
router.post('/admin',requireAdmin,asyncRoute(async(req,res)=>{
  const fullName=String(req.body.fullName||'').trim(),email=String(req.body.email||'').trim().toLowerCase(),phone=String(req.body.phone||'').trim(),password=String(req.body.password||'');
  if(!fullName||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!phone||password.length<10)return res.status(400).json({error:'Enter valid name, email, phone and a password of at least 10 characters.'});
  const driver=await Driver.create({fullName,email,phone,password});
  res.status(201).json({driver:{driverId:driver.driverId,fullName,email,phone,active:driver.active}});
}));
router.get('/admin',requireAdmin,asyncRoute(async(req,res)=>{
  const drivers=await Driver.find().select('-password').sort({createdAt:-1}).lean();
  res.json({drivers});
}));
router.patch('/admin/:id',requireAdmin,asyncRoute(async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid driver ID.'});
  const driver=await Driver.findById(req.params.id);
  if(!driver)return res.status(404).json({error:'Driver not found.'});
  if(req.body.active!==undefined){
    if(typeof req.body.active!=='boolean')return res.status(400).json({error:'Active must be a boolean value.'});
    driver.active=req.body.active;
  }
  await driver.save();
  res.json({driver:await Driver.findById(driver._id).select('-password')});
}));
module.exports=router;

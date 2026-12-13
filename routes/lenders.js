const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { GridFSBucket, ObjectId } = require('mongodb');
const Lender = require('../Models/lenderModel');
const Car = require('../Models/carModel');
const Booking = require('../Models/bookingModel');
const LenderPayout = require('../Models/lenderPayoutModel');
const requireAdmin = require('../middleware/requireAdmin');
const requireLender = require('../middleware/requireLender');
const loginRateLimit = require('../middleware/loginRateLimit');

const router = express.Router();
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;
function documentBucket() {
  if (!mongoose.connection.db) throw new Error('Database is not ready for document storage.');
  return new GridFSBucket(mongoose.connection.db, { bucketName: 'lenderDocuments' });
}
function establishSession(req, lender) {
  return new Promise((resolve,reject)=>req.session.regenerate(error=>{
    if(error)return reject(error);
    req.session.role='lender';
    req.session.lenderId=lender._id.toString();
    req.session.lenderCode=lender.lenderId; req.session.lenderEmail=lender.email;
    req.session.lenderName=lender.fullName;
    req.session.save(saveError=>saveError?reject(saveError):resolve());
  }));
}

router.post('/register', loginRateLimit, asyncRoute(async(req,res)=>{
  const fullName=String(req.body.fullName||'').trim();
  const email=String(req.body.email||'').trim().toLowerCase();
  const phone=String(req.body.phone||'').trim();
  const password=String(req.body.password||'');
  const accountType=req.body.accountType==='company'?'company':'individual';
  const companyName=String(req.body.companyName||'').trim();
  if(!fullName||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!phone||password.length<10) return res.status(400).json({error:'Enter your name, valid email, phone and a password of at least 10 characters.'});
  if(accountType==='company'&&!companyName) return res.status(400).json({error:'Company name is required for a company account.'});
  const lender=await Lender.create({fullName,email,phone,password,accountType,companyName});
  await establishSession(req,lender);
  res.status(201).json({message:'Lender application submitted. Upload verification documents while the account is under review.',lender:{lenderId:lender.lenderId,fullName:lender.fullName,email:lender.email,verificationStatus:lender.verificationStatus}});
}));

router.post('/login',loginRateLimit,asyncRoute(async(req,res)=>{
  const email=String(req.body.email||'').trim().toLowerCase(),password=String(req.body.password||'');
  if(!email||!password)return res.status(400).json({error:'Email and password are required.'});
  const lender=await Lender.findOne({email}).select('+password');
  if(!lender||!lender.active||!(await lender.verifyPassword(password)))return res.status(401).json({error:'Invalid credentials or inactive account.'});
  await establishSession(req,lender);
  res.json({message:'Signed in.',lender:{lenderId:lender.lenderId,fullName:lender.fullName,verificationStatus:lender.verificationStatus}});
}));

router.post('/logout',(req,res,next)=>{
  if(!req.session||req.session.role!=='lender')return res.status(401).json({error:'Lender sign-in required.'});
  req.session.destroy(error=>{if(error)return next(error);res.clearCookie('rentacar.sid');res.json({message:'Signed out.'});});
});

router.get('/me',requireLender,asyncRoute(async(req,res)=>{
  const lender=await Lender.findById(req.session.lenderId).select('-password').lean();
  const [cars,bookings,payouts]=await Promise.all([
    Car.find({owner:lender._id}).sort({createdAt:-1}).lean(),
    Booking.find({lender:lender._id}).populate('car','name brand model').sort({createdAt:-1}).lean(),
    LenderPayout.find({lender:lender._id}).populate('booking','customerName pickupAt dropoffAt').sort({createdAt:-1}).lean()
  ]);
  res.json({lender,cars,bookings,payouts});
}));

router.post('/documents',requireLender,asyncRoute(async(req,res)=>{
  if(req.lender.verificationStatus==='suspended')return res.status(403).json({error:'Suspended lender accounts cannot upload documents.'});
  const purpose=String(req.body.purpose||'');
  const allowed=['identity','business_license','vehicle_registration','vehicle_insurance'];
  if(!allowed.includes(purpose))return res.status(400).json({error:'Choose a supported document type.'});
  let car=null;
  if(['vehicle_registration','vehicle_insurance'].includes(purpose)){
    if(!mongoose.isValidObjectId(req.body.carId))return res.status(400).json({error:'Select a valid vehicle for this document.'});
    car=await Car.findOne({_id:req.body.carId,owner:req.session.lenderId});
    if(!car)return res.status(404).json({error:'Vehicle not found in your account.'});
  }
  const dataUrl=String(req.body.dataUrl||'');
  if(dataUrl.length>Math.ceil(DOCUMENT_MAX_BYTES*4/3)+300)return res.status(413).json({error:'Document must be 5 MB or smaller.'});
  const match=dataUrl.match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/]+=*)$/);
  if(!match)return res.status(400).json({error:'Upload a PDF, JPG or PNG document.'});
  const buffer=Buffer.from(match[2],'base64');
  if(!buffer.length||buffer.length>DOCUMENT_MAX_BYTES)return res.status(413).json({error:'Document must be 5 MB or smaller.'});
  const valid=match[1]==='application/pdf'?buffer.subarray(0,5).toString()==='%PDF-':match[1]==='image/jpeg'?(buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff):buffer.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
  if(!valid)return res.status(400).json({error:'The document content does not match its file type.'});
  const fileId=new ObjectId(),bucket=documentBucket();
  const fileName=String(req.body.fileName||purpose).replace(/[\\/\u0000-\u001f]/g,'_').slice(0,180);
  await new Promise((resolve,reject)=>{const stream=bucket.openUploadStreamWithId(fileId,fileName,{metadata:{lenderId:req.session.lenderId,purpose,contentType:match[1]}});stream.on('error',reject);stream.on('finish',resolve);stream.end(buffer);});
  const lender=await Lender.findById(req.session.lenderId);
  lender.documents.push({fileId,purpose,car:car?car._id:null,fileName,contentType:match[1],size:buffer.length});
  try{await lender.save();}catch(error){await bucket.delete(fileId).catch(()=>{});throw error;}
  res.status(201).json({message:'Document uploaded for verification.',document:lender.documents[lender.documents.length-1]});
}));

async function streamDocument(lender, documentId, res) {
  const doc=lender.documents.id(documentId);
  if(!doc)return res.status(404).end();
  const bucket=documentBucket();
  const files=await bucket.find({_id:doc.fileId,'metadata.lenderId':lender._id.toString()}).limit(1).toArray();
  if(!files.length)return res.status(404).end();
  res.set('Content-Type',doc.contentType);
  res.set('Content-Disposition','inline; filename="'+doc.fileName.replace(/["\\\\\\r\\n]/g,'_')+'"');
  res.set('Cache-Control','private, no-store');
  res.set('X-Content-Type-Options','nosniff');
  bucket.openDownloadStream(doc.fileId).on('error',()=>{if(!res.headersSent)res.status(404).end();else res.destroy();}).pipe(res);
}

router.get('/documents/:id',requireLender,asyncRoute(async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).end();
  const lender=await Lender.findOne({_id:req.session.lenderId,active:true,'documents._id':req.params.id});
  if(!lender)return res.status(404).end();
  await streamDocument(lender,req.params.id,res);
}));

router.get('/admin/documents/:id',requireAdmin,asyncRoute(async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).end();
  const lender=await Lender.findOne({'documents._id':req.params.id});
  if(!lender)return res.status(404).end();
  await streamDocument(lender,req.params.id,res);
}));
router.get('/vehicle-options',requireLender,asyncRoute(async(req,res)=>{
  const brand=String(req.query.brand||'').trim();
  const filter={};
  if(brand)filter.brand=brand;
  const [brands,models,categories,pickupLocations]=await Promise.all([
    Car.distinct('brand',{brand:{$exists:true,$nin:['',null]}}),
    Car.distinct('model',{...filter,model:{$exists:true,$nin:['',null]}}),
    Car.distinct('category',{category:{$exists:true,$nin:['',null]}}),
    Car.distinct('pickupLocation',{pickupLocation:{$exists:true,$nin:['',null]}})
  ]);
  const clean=values=>values.map(value=>String(value||'').trim()).filter(Boolean).sort((a,b)=>a.localeCompare(b));
  res.set('Cache-Control','private, no-store');
  res.json({brands:clean(brands),models:clean(models),categories:clean(categories),pickupLocations:clean(pickupLocations),transmissions:['Automatic','Manual'],fuels:['Petrol','Diesel','Hybrid','Electric'],seats:[2,4,5,6,7,8,9,12,15]});
}));

router.post('/cars',requireLender,asyncRoute(async(req,res)=>{
  if(req.lender.verificationStatus!=='approved')return res.status(403).json({error:'Your lender account must be verified before adding vehicles.'});
  const allowed=['name','brand','model','year','category','transmission','fuel','seats','dailyRate','currency','description','pickupLocation'];
  const data={};allowed.forEach(key=>{if(req.body[key]!==undefined)data[key]=req.body[key];});
  const car=await Car.create({...data,owner:req.session.lenderId,approvalStatus:'pending',available:false});
  res.status(201).json({message:'Vehicle submitted for admin verification.',car});
}));

router.patch('/cars/:id',requireLender,asyncRoute(async(req,res)=>{
  if(req.lender.verificationStatus!=='approved')return res.status(403).json({error:'Your lender account must be verified before editing vehicles.'});
  const car=await Car.findOne({_id:req.params.id,owner:req.session.lenderId});
  if(!car)return res.status(404).json({error:'Vehicle not found in your lender account.'});
  const activeBooking=await Booking.exists({car:car._id,status:{$in:['pending','confirmed','active']}});
  if(activeBooking)return res.status(409).json({error:'This vehicle has an active or pending booking. Contact DriveGo operations before changing its details.'});
  const allowed=['name','brand','model','year','category','transmission','fuel','seats','dailyRate','currency','description','pickupLocation'];
  allowed.forEach(key=>{if(req.body[key]!==undefined)car[key]=req.body[key];});
  car.approvalStatus='pending';
  car.available=false;
  car.approvalNotes='Updated by vehicle owner; administrator re-review required.';
  car.reviewedAt=null;
  car.reviewedBy=null;
  await car.save();
  res.json({message:'Vehicle updated and returned to the approval queue.',car});
}));
router.patch('/cars/:id/availability',requireLender,asyncRoute(async(req,res)=>{
  if(typeof req.body.available!=='boolean')return res.status(400).json({error:'Availability must be true or false.'});
  const car=await Car.findOne({_id:req.params.id,owner:req.session.lenderId,approvalStatus:'approved'});
  if(!car)return res.status(404).json({error:'Approved vehicle not found.'});
  car.available=req.body.available;
  await car.save();
  res.json({message:'Vehicle availability updated.',car});
}));

router.post('/bookings/:id/decision',requireLender,asyncRoute(async(req,res)=>{
  const decision=String(req.body.decision||'');
  if(!['accept','reject'].includes(decision))return res.status(400).json({error:'Decision must be accept or reject.'});
  if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid booking ID.'});
  const booking=await Booking.findOneAndUpdate(
    {_id:req.params.id,lender:req.session.lenderId,status:'pending',lenderApprovalStatus:'pending'},
    {$set:{lenderApprovalStatus:decision==='accept'?'approved':'rejected',lenderDecisionAt:new Date(),lenderDecisionNote:String(req.body.note||'').trim().slice(0,300),status:decision==='accept'?'confirmed':'cancelled'}},
    {returnDocument:'after',runValidators:true}
  );
  if(!booking)return res.status(404).json({error:'Pending booking request not found in your lender account.'});
  res.json({message:decision==='accept'?'Booking accepted and confirmed.':'Booking declined.',booking});
}));

router.get('/payouts',requireLender,asyncRoute(async(req,res)=>{
  const payouts=await LenderPayout.find({lender:req.session.lenderId}).populate('booking','customerName totalPrice pickupAt dropoffAt status').sort({createdAt:-1}).lean();
  res.json({payouts});
}));

router.get('/admin',requireAdmin,asyncRoute(async(req,res)=>{
  const [lenders,cars,payouts]=await Promise.all([
    Lender.find().select('-password').sort({createdAt:-1}).lean(),
    Car.find({owner:{$ne:null}}).populate('owner','lenderId fullName email').sort({createdAt:-1}).lean(),
    LenderPayout.find().populate('lender','lenderId fullName').populate('booking','customerName totalPrice status').sort({createdAt:-1}).limit(500).lean()
  ]);
  res.json({lenders,cars,payouts});
}));

router.patch('/admin/:id',requireAdmin,asyncRoute(async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid lender ID.'});
  const lender=await Lender.findById(req.params.id);
  if(!lender)return res.status(404).json({error:'Lender not found.'});
  if(req.body.verificationStatus!==undefined){
    if(!['approved','rejected','suspended'].includes(req.body.verificationStatus))return res.status(400).json({error:'Invalid lender verification status.'});
    if(req.body.verificationStatus==='approved'){
      const requiredDocs=lender.accountType==='company'?['identity','business_license']:['identity'];
      const missing=requiredDocs.filter(purpose=>!lender.documents.some(doc=>doc.purpose===purpose));
      if(missing.length)return res.status(409).json({error:'Cannot approve lender until these documents are uploaded: '+missing.join(', ')});
    }
    lender.verificationStatus=req.body.verificationStatus;
    if(req.body.verificationStatus==='approved')lender.active=true;
    if(req.body.verificationStatus==='suspended')lender.active=false;
  }
  if(req.body.active!==undefined){if(typeof req.body.active!=='boolean')return res.status(400).json({error:'Active must be a boolean.'});lender.active=req.body.active;}
  if(req.body.platformFeePercent!==undefined){const fee=Number(req.body.platformFeePercent);if(!Number.isFinite(fee)||fee<0||fee>100)return res.status(400).json({error:'Platform fee must be between 0 and 100.'});lender.platformFeePercent=fee;}
  if(req.body.verificationNotes!==undefined)lender.verificationNotes=String(req.body.verificationNotes).trim().slice(0,500);
  await lender.save();
  res.json({message:'Lender account updated.',lender:await Lender.findById(lender._id).select('-password').lean()});
}));

router.patch('/admin/cars/:id/review',requireAdmin,asyncRoute(async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid vehicle ID.'});
  const status=String(req.body.approvalStatus||'');
  if(!['approved','rejected','suspended'].includes(status))return res.status(400).json({error:'Invalid vehicle review status.'});
  const car=await Car.findOne({_id:req.params.id,owner:{$ne:null}});
  if(!car)return res.status(404).json({error:'Lender vehicle not found.'});
  if(status==='approved'){
    const lender=await Lender.findOne({_id:car.owner,active:true,verificationStatus:'approved'});
    if(!lender)return res.status(409).json({error:'The vehicle owner must be verified before approving a vehicle.'});
    const requiredDocs=['vehicle_registration','vehicle_insurance'];
    const missing=requiredDocs.filter(purpose=>!lender.documents.some(doc=>doc.purpose===purpose&&String(doc.car)===String(car._id)));
    if(missing.length)return res.status(409).json({error:'Cannot approve vehicle until these documents are uploaded: '+missing.join(', ')});
  }
  car.approvalStatus=status;
  car.approvalNotes=String(req.body.note||'').trim().slice(0,500);
  car.reviewedAt=new Date();
  car.reviewedBy=req.session.adminId||null;
  car.available=status==='approved'&&req.body.available!==false;
  await car.save();
  res.json({message:'Vehicle review saved.',car});
}));

router.patch('/admin/payouts/:id/status',requireAdmin,asyncRoute(async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid payout ID.'});
  const payout=await LenderPayout.findById(req.params.id);
  if(!payout)return res.status(404).json({error:'Lender payout not found.'});
  const status=String(req.body.status||'');
  const allowed={pending:['approved','held','reversed'],approved:['paid','held','reversed'],held:['approved','reversed'],paid:[],reversed:[]};
  if(!Object.prototype.hasOwnProperty.call(allowed,status)||!allowed[payout.status].includes(status))return res.status(409).json({error:'Invalid payout status transition.'});
  payout.status=status;
  payout.actorAdmin=req.session.adminId||null;
  payout.notes=String(req.body.note||payout.notes||'').trim().slice(0,500);
  if(status==='paid')payout.paidAt=new Date();
  await payout.save();
  res.json({message:'Payout status updated.',payout});
}));

module.exports=router;

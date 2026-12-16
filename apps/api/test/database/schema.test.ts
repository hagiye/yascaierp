import { verifyAccountingHttp } from './accounting-http.js';
import { verifyQmsHttp } from './qms-http.js';
import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { verifyAuthHttp } from './auth-http.js';
import { verifyCatalogHttp } from './catalog-http.js';
import { verifyOrdersHttp } from './orders-http.js';
import { verifyMaterialsHttp } from './materials-http.js';
import { verifyProcurementHttp } from './procurement-http.js';
import { verifyManufacturingHttp } from './manufacturing-http.js';
import { verifyQualityHttp } from './quality-http.js';
import { verifyReleaseHttp } from './release-http.js';
import { verifyWarehouseHttp } from './warehouse-http.js';
import { verifyShippingHttp } from './shipping-http.js';
import { verifyForecastingHttp } from './forecasting-http.js';
import { verifyNotificationsHttp } from './notifications-http.js';
import { verifyReportsHttp } from './reports-http.js';
import { verifyAttendanceHttp } from './attendance-http.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { config } from 'dotenv';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '../../src/generated/prisma/client.js';

config({ quiet: true });
const require = createRequire(import.meta.url);

test('empty database migration and relational integrity (DEMO/UNAPPROVED fixtures)', async t => {
  assert.notEqual(process.env.NODE_ENV, 'production', 'Never run schema fixtures in production');
  const adminUrl = new URL(process.env.TEST_DATABASE_ADMIN_URL ?? process.env.DATABASE_URL ?? '');
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(adminUrl.hostname), 'Only local PostgreSQL is allowed');
  const name = 'yascai_schema_test_' + randomUUID().replaceAll('-', '');
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  const testUrl = new URL(adminUrl); testUrl.pathname = '/' + name;
  let db: pg.Client | undefined;
  let prisma: PrismaClient | undefined;
  let created = false;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
  await admin.query(`ALTER DATABASE "${name}" SET timezone TO 'Africa/Nairobi'`);
    created = true;
    db = new pg.Client({ connectionString: testUrl.toString() });
    await db.connect();
    assert.equal((await db.query(`SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema='public'`)).rows[0].count, 0);
    function cli(args: string[]) {
      const run = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), ...args], {
        cwd: process.cwd(), env: { ...process.env, DATABASE_URL: testUrl.toString() }, encoding: 'utf8', timeout: 120000,
      });
      // Do not print connection URLs or environment credentials on failure.
      assert.equal(run.error, undefined, 'Prisma CLI process must start');
      assert.equal(run.status, 0, 'Prisma CLI failed: ' + ((run.stderr ?? '') + (run.stdout ?? '')).replaceAll(testUrl.toString(), '[test database]'));
      return run.stdout;
    }
    let migrated = false;
    await t.test('versioned migrations apply to an empty database and redeploy is idempotent', async () => {
      cli(['migrate', 'deploy']);
      assert.equal((await db!.query(`SELECT count(*)::int AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL`)).rows[0].count, readdirSync('prisma/migrations',{withFileTypes:true}).filter(e=>e.isDirectory()).length);
      cli(['migrate', 'deploy']);
      cli(['migrate', 'status']);
      cli(['migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--exit-code']);
      migrated = true;
    });
    if (!migrated) return;
    prisma = new PrismaClient({ adapter: new PrismaPg({ options:'-c timezone=UTC',connectionString: testUrl.toString() }) });
    await t.test('controlled quality evidence, independent approvals and CAPA closure HTTP gates',async()=>{await verifyQmsHttp(testUrl.toString(),prisma!);});
    await t.test('Prisma sessions preserve UTC instants independently of database timezone',async()=>{
      const zone=await prisma!.$queryRaw<{TimeZone:string}[]>`SHOW TIME ZONE`;
      assert.equal(zone[0]!.TimeZone,'UTC');
      const instant=new Date('2028-02-29T21:00:00.123Z');
      const u=await prisma!.user.create({data:{email:randomUUID()+'@utc-demo.invalid',displayName:'DEMO/UNAPPROVED UTC fixture',active:false,developmentOnly:true,createdAt:instant}});
      const exact=await prisma!.$queryRaw<{exact:boolean}[]>`SELECT "createdAt"=TIMESTAMPTZ '2028-02-29 21:00:00.123+00' AS exact FROM "User" WHERE id=${u.id}::uuid`;
      assert.equal(exact[0]!.exact,true);assert.equal(u.createdAt.toISOString(),instant.toISOString());
    });
    await t.test('authentication and role guards use real persisted sessions', async () => { await verifyAuthHttp(testUrl.toString(),prisma!); });
    await t.test('six product definitions, approvals and version isolation', async () => { await verifyCatalogHttp(testUrl.toString(),prisma!); });
    await t.test('confirmed orders, state gates, atomic events and notification retry', async () => { await verifyOrdersHttp(testUrl.toString(),prisma!); });
    await t.test('material demand, incoming QC evidence, concurrent reservations and immutable issues', async () => { await verifyMaterialsHttp(testUrl.toString(),prisma!); });
    await t.test('independent Finance authority, partial receiving, incoming QC and usable stock', async () => { await verifyProcurementHttp(testUrl.toString(),prisma!); });
    await t.test('manufacturing material issues, frozen execution, ordered QC gates and concurrency', async () => { await verifyManufacturingHttp(testUrl.toString(),prisma!); });
    await t.test('mandatory stage QC, immutable failures, QA disposition, authorized rework and retest', async () => { await verifyQualityHttp(testUrl.toString(),prisma!); });
    await t.test('final current QC, packaging, QA authority, corrections, rework and immutable release', async () => { await verifyReleaseHttp(testUrl.toString(),prisma!); });
    await t.test('QA release dependency, controlled Store receipt, duplicate/concurrent receiving and notifications', async () => { await verifyWarehouseHttp(testUrl.toString(),prisma!); });
    await t.test('received released stock shipping, fulfillment, concurrent allocations and physical return control', async () => { await verifyShippingHttp(testUrl.toString(),prisma!); });
    await t.test('reviewed forecasts, transactional consumption, immutable revisions and consolidated demand', async () => { await verifyForecastingHttp(testUrl.toString(),prisma!); });
    await t.test('notification recipient isolation, preferences, idempotent acknowledgement and concurrent escalation',async()=>{await verifyNotificationsHttp(testUrl.toString(),prisma!);});
    await t.test('report role filters, snapshot exports, schedules and report recipient isolation',async()=>{await verifyReportsHttp(testUrl.toString(),prisma!);});
    await t.test('attendance reconciliation, immutable corrections, approval authority and monthly reviewed summaries',async()=>{await verifyAttendanceHttp(testUrl.toString(),prisma!);});
    await t.test('standalone accounting posting, settlement, reconciliation, reversal, concurrency and close gates',async()=>{await verifyAccountingHttp(testUrl.toString(),prisma!);});
    const sql = db;
    let seq = 0;
    const reference = () => 'DEMO/UNAPPROVED-' + (++seq);
    async function insert(table: string, values: Record<string, unknown>) {
      const columns = Object.keys(values);
      const result = await sql.query<{ id: string }>(`INSERT INTO "${table}" (${columns.map(c => '"'+c+'"').join(',')}) VALUES (${columns.map((_,i) => '$'+(i+1)).join(',')}) RETURNING id`, Object.values(values));
      return result.rows[0]!.id;
    }
    async function rejects(operation: () => Promise<unknown>, code = '23514') {
      await assert.rejects(operation, (e: unknown) => { assert.equal((e as {code:string}).code, code); return true; });
    }
    const user = await insert('User', {email:'demo-unapproved@example.invalid',displayName:'DEMO/UNAPPROVED',updatedAt:new Date(),developmentOnly:true});
    const unit = await insert('Unit', {code:'DEMO-KG',name:'DEMO/UNAPPROVED kg',dimension:'mass'});
    const customer = await insert('Customer', {code:reference(),name:'DEMO/UNAPPROVED'});
    const contract = await insert('ContractReference', {reference:reference(),customerId:customer});
    const product = await insert('Product', {code:reference(),name:'DEMO/UNAPPROVED',category:'LABELING_CASEIN',unitId:unit});
    const material = await insert('RawMaterial', {code:reference(),name:'DEMO/UNAPPROVED',unitId:unit});
    const orderData = {reference:reference(),idempotencyKey:reference(),customerId:customer,contractId:contract,createdById:user,deliveryDueAt:new Date()};
    const order = await insert('SalesOrder',orderData);
    const item = await insert('OrderItem',{orderId:order,productId:product,unitId:unit,lineNumber:1,quantity:'10.123456'});
    const item2 = await insert('OrderItem',{orderId:order,productId:product,unitId:unit,lineNumber:2,quantity:'20'});
    const bom = await insert('BomRevision',{productId:product,unitId:unit,createdById:user,revision:1,baseQuantity:'1',yieldFactor:'1'});
    await insert('BomLine',{bomId:bom,materialId:material,unitId:unit,lineNumber:1,quantity:'0.1'});
    const template = await insert('ProductionTemplateVersion',{productId:product,createdById:user,version:1,name:'DEMO/UNAPPROVED'});
    const stageSpec = await insert('QCSpecification',{productId:product,createdById:user,version:1,scope:'STAGE'});
    const finalSpec = await insert('QCSpecification',{productId:product,createdById:user,version:1,scope:'FINAL'});
    const incomingSpec = await insert('QCSpecification',{materialId:material,createdById:user,version:1,scope:'INCOMING'});
    const sourceStage = await insert('StageDefinition',{templateId:template,qcSpecificationId:stageSpec,sequence:1,name:'DEMO/UNAPPROVED',instructions:'DEMO/UNAPPROVED'});
    const checkData = {code:'DEMO/UNAPPROVED',methodReference:'DEMO/UNAPPROVED',kind:'QUALITATIVE',expectedValue:'DEMO/UNAPPROVED pass',sampleRule:'DEMO/UNAPPROVED'};
    const sourceCheck = await insert('QCCheckDefinition',{...checkData,specificationId:stageSpec});
    const finalSource = await insert('QCCheckDefinition',{...checkData,specificationId:finalSpec});
    const incomingSource = await insert('QCCheckDefinition',{...checkData,specificationId:incomingSpec});
    const batchData = {orderItemId:item,bomId:bom,templateId:template,unitId:unit,createdById:user,plannedQuantity:'5.123456',bomSnapshot:'{"label":"DEMO/UNAPPROVED"}',templateSnapshot:'{"label":"DEMO/UNAPPROVED"}'};
    const batch = await insert('ProductionBatch',{...batchData,reference:reference(),idempotencyKey:reference()});
    const batch2 = await insert('ProductionBatch',{...batchData,plannedQuantity:'5',reference:reference(),idempotencyKey:reference()});
    const stageData = {batchId:batch,sourceStageId:sourceStage,sequence:1,name:'DEMO/UNAPPROVED',instructions:'DEMO/UNAPPROVED',mandatoryQC:true,requiredRole:'PRODUCTION'};
    const stage = await insert('BatchStage',stageData);
    const frozenData = {...checkData,mandatory:true,requiredRole:'QC_TECHNICIAN',specificationVersion:1,batchId:batch,sourceCheckId:sourceCheck,scope:'STAGE',stageId:stage};
    const frozen = await insert('FrozenQCCheck',frozenData);
    const finalCheck = await insert('FrozenQCCheck',{...frozenData,scope:'FINAL',stageId:null,sourceCheckId:finalSource});
    const attemptData = {reference:reference(),attemptNumber:1,scope:'STAGE',batchId:batch,stageId:stage,sampleIdentity:'DEMO/UNAPPROVED',instrumentReference:'DEMO/UNAPPROVED',observedAt:new Date(),recordedById:user};
    const failed = await insert('QCAttempt',attemptData);
    const result = await insert('QCResult',{attemptId:failed,checkId:frozen,outcome:'FAIL',qualitativeValue:'DEMO/UNAPPROVED failed',evidence:'{"label":"DEMO/UNAPPROVED"}'});
    await insert('QCReview',{attemptId:failed,reviewerId:user,outcome:'FAIL',reason:'DEMO/UNAPPROVED'});
    const nc = await insert('Nonconformity',{reference:reference(),attemptId:failed,raisedById:user,description:'DEMO/UNAPPROVED'});
    const disposition = await insert('Disposition',{nonconformityId:nc,authorizedById:user,kind:'AUTHORIZE_REWORK',reason:'DEMO/UNAPPROVED',instructions:'DEMO/UNAPPROVED'});
    const rework = await insert('ReworkAuthorization',{reference:reference(),dispositionId:disposition,batchId:batch,instructions:'DEMO/UNAPPROVED',retestInstructions:'DEMO/UNAPPROVED'});
    const retest = await insert('QCAttempt',{...attemptData,reference:reference(),attemptNumber:2,reworkId:rework});
    await insert('QCResult',{attemptId:retest,checkId:frozen,outcome:'PASS',qualitativeValue:checkData.expectedValue,evidence:'{"label":"DEMO/UNAPPROVED"}'});

    // These are structural fixtures, not authorized production or workflow proof.
    const releaseData = {reviewerId:user,specificationId:finalSpec,decision:'APPROVE',expiresOn:'2099-12-31',quantity:'5.123456',reason:'DEMO/UNAPPROVED structural fixture'};
    const release = await insert('QARelease',{...releaseData,batchId:batch,reference:reference(),idempotencyKey:reference()});
    const release2 = await insert('QARelease',{...releaseData,quantity:'5',batchId:batch2,reference:reference(),idempotencyKey:reference()});
    const lotData = {batchId:batch,releaseId:release,unitId:unit,quantity:'5.123456',onHandQuantity:'5.123456'};
    const lot = await insert('FinishedGoodsLot',{...lotData,reference:reference()});
    const transfer = await insert('PreDeliveryTransfer',{reference:reference(),idempotencyKey:reference(),lotId:lot,requestedById:user,quantity:'5.123456'});
    const receipt = await insert('PreDeliveryReceipt',{reference:reference(),idempotencyKey:reference(),transferId:transfer,receivedById:user,receivedAt:new Date(),quantity:'5.123456',location:'DEMO/UNAPPROVED'});
    const shipmentData = {orderId:order,createdById:user,destination:'DEMO/UNAPPROVED',transporterReference:'DEMO/UNAPPROVED',plannedAt:new Date()};
    const shipment = await insert('Shipment',{...shipmentData,reference:reference(),idempotencyKey:reference()});
    const shipment2 = await insert('Shipment',{...shipmentData,reference:reference(),idempotencyKey:reference()});
    const shippingLine = {orderItemId:item,receiptId:receipt,unitId:unit,lineNumber:1};
    await insert('ShipmentItem',{...shippingLine,shipmentId:shipment,quantity:'2'});
    await insert('ShipmentItem',{...shippingLine,shipmentId:shipment2,quantity:'3.123456'});

    await t.test('multiple lines/batches and partial shipments preserve exact decimal traceability',async () => {
      const rows = await prisma!.shipmentItem.findMany({where:{shipment:{orderId:order}},include:{receipt:{include:{transfer:{include:{lot:{include:{release:true,batch:true}}}}}}}});
      assert.equal(rows.length,2);
      assert.equal(rows.reduce((sum,r)=>sum.plus(r.quantity),new Prisma.Decimal(0)).toFixed(6),'5.123456');
      for(const row of rows){const stock=row.receipt.transfer.lot;assert.equal(stock.batch.id,batch);assert.equal(stock.release.id,release);assert.equal(stock.batch.orderItemId,row.orderItemId);}
      assert.equal(await prisma!.productionBatch.count({where:{orderItemId:item}}),2);
      assert.equal(await prisma!.orderItem.count({where:{orderId:order}}),2);
      assert.equal((await prisma!.orderItem.findUniqueOrThrow({where:{id:item}})).quantity.toFixed(6),'10.123456');
    });
    await t.test('foreign keys, references, line uniqueness and idempotency reject invalid records',async () => {
      await rejects(()=>insert('OrderItem',{orderId:randomUUID(),productId:product,unitId:unit,lineNumber:1,quantity:'1'}),'23503');
      await rejects(()=>insert('OrderItem',{orderId:order,productId:product,unitId:unit,lineNumber:1,quantity:'1'}),'23505');
      await rejects(()=>insert('SalesOrder',{...orderData,reference:reference()}),'23505');
      await rejects(()=>sql.query('DELETE FROM "Customer" WHERE id=$1',[customer]),'23503');
    });
    await t.test('mismatched customers, releases, order items and frozen criteria cannot break traceability',async () => {
      const otherCustomer=await insert('Customer',{code:reference(),name:'DEMO/UNAPPROVED'});
      await rejects(()=>insert('SalesOrder',{...orderData,reference:reference(),idempotencyKey:reference(),customerId:otherCustomer}));
      await rejects(()=>insert('FinishedGoodsLot',{...lotData,reference:reference(),releaseId:release2}));
      await rejects(()=>insert('ShipmentItem',{...shippingLine,shipmentId:shipment,lineNumber:2,quantity:'1',orderItemId:item2}));
      await rejects(()=>insert('FrozenQCCheck',{...frozenData,sourceCheckId:finalSource}));
      await rejects(()=>insert('QCResult',{attemptId:failed,checkId:finalCheck,outcome:'PASS',qualitativeValue:checkData.expectedValue,evidence:'{}'}));
    });
    await t.test('stock bounds, nonfinite numeric and invalid inspection subjects are rejected',async () => {
      await rejects(()=>sql.query('UPDATE "FinishedGoodsLot" SET "reservedQuantity"=6 WHERE id=$1',[lot]));
      await rejects(()=>insert('OrderItem',{orderId:order,productId:product,unitId:unit,lineNumber:3,quantity:'-1'}));
      await rejects(()=>insert('OrderItem',{orderId:order,productId:product,unitId:unit,lineNumber:3,quantity:'NaN'}));
      await rejects(()=>insert('QCAttempt',{...attemptData,reference:reference(),scope:'FINAL',stageId:stage}));
      await rejects(()=>insert('FrozenQCCheck',{...frozenData,scope:'FINAL',stageId:null,sourceCheckId:finalSource}),'23505');
    });
    await t.test('failed QC, retests, frozen criteria and stock/audit evidence are append-only',async () => {
      assert.equal(await prisma!.qCAttempt.count({where:{stageId:stage}}),2);
      assert.equal((await prisma!.qCResult.findUniqueOrThrow({where:{id:result}})).outcome,'FAIL');
      for(const table of ['QCAttempt','QCResult','QCReview','Nonconformity','Disposition','ReworkAuthorization','QARelease','FrozenQCCheck']) {
        await rejects(()=>sql.query(`UPDATE "${table}" SET "createdAt"=now()`));
        await rejects(()=>sql.query(`DELETE FROM "${table}"`));
      }
      await rejects(()=>sql.query('UPDATE "BatchStage" SET instructions=$1 WHERE id=$2',['tampered',stage]));
      await rejects(()=>sql.query('UPDATE "QCCheckDefinition" SET "expectedValue"=$1 WHERE id=$2',['tampered',sourceCheck]));
      const movement = await insert('FinishedStockMovement',{reference:reference(),idempotencyKey:reference(),lotId:lot,receiptId:receipt,kind:'RECEIPT',quantityDelta:'5.123456',reason:'DEMO/UNAPPROVED',actorId:user});
      await rejects(()=>sql.query('UPDATE "FinishedStockMovement" SET "quantityDelta"=1 WHERE id=$1',[movement]));
      await insert('AuditEntry',{actorId:user,entityType:'ProductionBatch',entityId:batch,action:'DEMO/UNAPPROVED',reason:'DEMO/UNAPPROVED',currentState:'{}'});
      await rejects(()=>sql.query('DELETE FROM "AuditEntry"'));
    });
    await t.test('raw-material procurement, incoming inspection and reservation link the same demand',async () => {
      const supplier=await insert('Supplier',{code:reference(),name:'DEMO/UNAPPROVED'});
      const mr=await insert('MaterialRequest',{reference:reference(),orderId:order,createdById:user});
      const ml=await insert('MaterialRequestLine',{requestId:mr,orderItemId:item,bomId:bom,materialId:material,unitId:unit,lineNumber:1,quantity:'1',needAt:new Date()});
      const pr=await insert('PurchaseRequest',{reference:reference(),idempotencyKey:reference(),supplierId:supplier,createdById:user,currency:'ETB'});
      const pl=await insert('PurchaseRequestLine',{requestId:pr,materialRequestLineId:ml,materialId:material,unitId:unit,lineNumber:1,quantity:'1',estimatedUnitCost:'10.123456',estimatedLandedCost:'11',needAt:new Date()});
      await insert('BudgetApproval',{requestId:pr,reviewerId:user,attempt:1,decision:'APPROVED',amount:'11',currency:'ETB',reason:'DEMO/UNAPPROVED',idempotencyKey:reference()});
      const gr=await insert('GoodsReceipt',{reference:reference(),idempotencyKey:reference(),receivedById:user,receivedAt:new Date()});
      const gl=await insert('GoodsReceiptLine',{receiptId:gr,purchaseLineId:pl,unitId:unit,lineNumber:1,quantity:'1'});
      const rawLot=await insert('RawMaterialLot',{reference:reference(),receiptLineId:gl,materialId:material,unitId:unit,receivedQuantity:'1',onHandQuantity:'1'});
      const incoming=await insert('FrozenQCCheck',{...checkData,mandatory:true,requiredRole:'QC_TECHNICIAN',specificationVersion:1,scope:'INCOMING',rawLotId:rawLot,sourceCheckId:incomingSource});
      const incomingAttempt=await insert('QCAttempt',{...attemptData,reference:reference(),batchId:null,stageId:null,rawLotId:rawLot,scope:'INCOMING'});
      await insert('QCResult',{attemptId:incomingAttempt,checkId:incoming,outcome:'FAIL',qualitativeValue:'DEMO/UNAPPROVED fail',evidence:'{}'});
      await insert('StockReservation',{reference:reference(),idempotencyKey:reference(),lotId:rawLot,requestLineId:ml,batchId:batch,createdById:user,quantity:'0.1'});
      await insert('RawStockMovement',{reference:reference(),idempotencyKey:reference(),lotId:rawLot,actorId:user,kind:'RECEIPT',quantityDelta:'1',reason:'DEMO/UNAPPROVED'});
      await rejects(()=>sql.query('UPDATE "RawMaterialLot" SET "onHandQuantity"=-1 WHERE id=$1',[rawLot]));
      await rejects(()=>sql.query('DELETE FROM "RawStockMovement"'));
    });
    await t.test('outbox retry metadata can change while payload and audit facts cannot',async () => {
      const values={eventType:'DEMO/UNAPPROVED',entityType:'SalesOrder',entityId:order,payload:'{"label":"DEMO/UNAPPROVED"}',deduplicationKey:reference(),actorId:user};
      const event=await insert('OutboxEvent',values);
      await sql.query('UPDATE "OutboxEvent" SET attempts=1,status=$1 WHERE id=$2',['FAILED',event]);
      await rejects(()=>insert('OutboxEvent',values),'23505');
      await rejects(()=>sql.query('UPDATE "OutboxEvent" SET payload=$1 WHERE id=$2',['{}',event]));
      await insert('Notification',{eventId:event,recipientId:user,title:'DEMO/UNAPPROVED',message:'DEMO/UNAPPROVED',link:'/orders',deduplicationKey:reference()});
    });
  } finally {
    await prisma?.$disconnect();
    await db?.end();
    // Drop only the random database created above, never the configured database.
    if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.end();
  }
});

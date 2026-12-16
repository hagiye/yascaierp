CREATE TABLE "Company" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Company_code_key" ON "Company"("code");

CREATE TABLE "Branch" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  "companyId" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "Branch_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Branch_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "Branch_companyId_code_key" ON "Branch"("companyId","code");
CREATE INDEX "Branch_companyId_active_idx" ON "Branch"("companyId","active");

CREATE TABLE "Department" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  "companyId" UUID NOT NULL,
  "branchId" UUID,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "Department_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Department_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "Department_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "Department_companyId_code_key" ON "Department"("companyId","code");
CREATE INDEX "Department_companyId_active_idx" ON "Department"("companyId","active");
CREATE INDEX "Department_branchId_active_idx" ON "Department"("branchId","active");

CREATE TABLE "CompanyMembership" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  "userId" UUID NOT NULL,
  "companyId" UUID NOT NULL,
  "branchId" UUID,
  "departmentId" UUID,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "revokedAt" TIMESTAMPTZ(6),
  CONSTRAINT "CompanyMembership_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CompanyMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "CompanyMembership_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "CompanyMembership_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "CompanyMembership_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "CompanyMembership_user_company_branch_department_key"
  ON "CompanyMembership"("userId","companyId","branchId","departmentId");
CREATE INDEX "CompanyMembership_userId_active_revokedAt_idx"
  ON "CompanyMembership"("userId","active","revokedAt");
CREATE INDEX "CompanyMembership_companyId_active_idx" ON "CompanyMembership"("companyId","active");
CREATE INDEX "CompanyMembership_branchId_active_idx" ON "CompanyMembership"("branchId","active");
CREATE INDEX "CompanyMembership_departmentId_active_idx" ON "CompanyMembership"("departmentId","active");

INSERT INTO "Company" ("id","updatedAt","code","name","active")
VALUES ('10000000-0000-4000-8000-000000000001', CURRENT_TIMESTAMP, 'YASCAI', 'YASCAI & Family PLC', true)
ON CONFLICT ("code") DO NOTHING;
INSERT INTO "Branch" ("id","updatedAt","companyId","code","name","active")
VALUES ('10000000-0000-4000-8000-000000000002', CURRENT_TIMESTAMP, '10000000-0000-4000-8000-000000000001', 'ADDIS', 'DEMO/UNAPPROVED Addis Ababa', true)
ON CONFLICT ("companyId","code") DO NOTHING;
INSERT INTO "Department" ("id","updatedAt","companyId","branchId","code","name","active")
VALUES ('10000000-0000-4000-8000-000000000003', CURRENT_TIMESTAMP, '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'ERP', 'DEMO/UNAPPROVED ERP', true)
ON CONFLICT ("companyId","code") DO NOTHING;
INSERT INTO "CompanyMembership" ("id","updatedAt","userId","companyId","branchId","departmentId","active")
SELECT gen_random_uuid(), CURRENT_TIMESTAMP, u."id",
       '10000000-0000-4000-8000-000000000001',
       '10000000-0000-4000-8000-000000000002',
       '10000000-0000-4000-8000-000000000003',
       true
FROM "User" u
WHERE NOT EXISTS (
  SELECT 1 FROM "CompanyMembership" cm
  WHERE cm."userId"=u."id" AND cm."companyId"='10000000-0000-4000-8000-000000000001'
);

ALTER TABLE "Customer"
  ADD COLUMN "companyId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000001',
  ADD COLUMN "branchId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000002',
  ADD COLUMN "departmentId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000003';
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "Customer_companyId_branchId_departmentId_idx" ON "Customer"("companyId","branchId","departmentId");

ALTER TABLE "ContractReference"
  ADD COLUMN "companyId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000001',
  ADD COLUMN "branchId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000002',
  ADD COLUMN "departmentId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000003';
ALTER TABLE "ContractReference" ADD CONSTRAINT "ContractReference_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ContractReference" ADD CONSTRAINT "ContractReference_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ContractReference" ADD CONSTRAINT "ContractReference_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ContractReference_companyId_branchId_departmentId_idx" ON "ContractReference"("companyId","branchId","departmentId");

ALTER TABLE "SalesOrder"
  ADD COLUMN "companyId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000001',
  ADD COLUMN "branchId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000002',
  ADD COLUMN "departmentId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000003';
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "SalesOrder_companyId_branchId_departmentId_idx" ON "SalesOrder"("companyId","branchId","departmentId");

ALTER TABLE "RawMaterialLot"
  ADD COLUMN "companyId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000001',
  ADD COLUMN "branchId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000002',
  ADD COLUMN "departmentId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000003';
ALTER TABLE "RawMaterialLot" ADD CONSTRAINT "RawMaterialLot_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "RawMaterialLot" ADD CONSTRAINT "RawMaterialLot_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "RawMaterialLot" ADD CONSTRAINT "RawMaterialLot_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "RawMaterialLot_companyId_branchId_departmentId_idx" ON "RawMaterialLot"("companyId","branchId","departmentId");

ALTER TABLE "ProductionBatch"
  ADD COLUMN "companyId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000001',
  ADD COLUMN "branchId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000002',
  ADD COLUMN "departmentId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000003';
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ProductionBatch" ADD CONSTRAINT "ProductionBatch_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "ProductionBatch_companyId_branchId_departmentId_idx" ON "ProductionBatch"("companyId","branchId","departmentId");

ALTER TABLE "FinishedGoodsLot"
  ADD COLUMN "companyId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000001',
  ADD COLUMN "branchId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000002',
  ADD COLUMN "departmentId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000003';
ALTER TABLE "FinishedGoodsLot" ADD CONSTRAINT "FinishedGoodsLot_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "FinishedGoodsLot" ADD CONSTRAINT "FinishedGoodsLot_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "FinishedGoodsLot" ADD CONSTRAINT "FinishedGoodsLot_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "FinishedGoodsLot_companyId_branchId_departmentId_idx" ON "FinishedGoodsLot"("companyId","branchId","departmentId");

ALTER TABLE "Shipment"
  ADD COLUMN "companyId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000001',
  ADD COLUMN "branchId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000002',
  ADD COLUMN "departmentId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000003';
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "Shipment_companyId_branchId_departmentId_idx" ON "Shipment"("companyId","branchId","departmentId");

ALTER TABLE "MaterialRequest"
  ADD COLUMN "companyId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000001',
  ADD COLUMN "branchId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000002',
  ADD COLUMN "departmentId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000003';
ALTER TABLE "MaterialRequest" ADD CONSTRAINT "MaterialRequest_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "MaterialRequest" ADD CONSTRAINT "MaterialRequest_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "MaterialRequest" ADD CONSTRAINT "MaterialRequest_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "MaterialRequest_companyId_branchId_departmentId_idx" ON "MaterialRequest"("companyId","branchId","departmentId");

ALTER TABLE "PurchaseRequest"
  ADD COLUMN "companyId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000001',
  ADD COLUMN "branchId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000002',
  ADD COLUMN "departmentId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000003';
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "PurchaseRequest_companyId_branchId_departmentId_idx" ON "PurchaseRequest"("companyId","branchId","departmentId");

ALTER TABLE "PreDeliveryTransfer"
  ADD COLUMN "companyId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000001',
  ADD COLUMN "branchId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000002',
  ADD COLUMN "departmentId" UUID NOT NULL DEFAULT '10000000-0000-4000-8000-000000000003';
ALTER TABLE "PreDeliveryTransfer" ADD CONSTRAINT "PreDeliveryTransfer_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PreDeliveryTransfer" ADD CONSTRAINT "PreDeliveryTransfer_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PreDeliveryTransfer" ADD CONSTRAINT "PreDeliveryTransfer_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "PreDeliveryTransfer_companyId_branchId_departmentId_idx" ON "PreDeliveryTransfer"("companyId","branchId","departmentId");

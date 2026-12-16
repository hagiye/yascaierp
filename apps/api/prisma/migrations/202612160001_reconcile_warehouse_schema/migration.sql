-- CreateTable
CREATE TABLE "WarehouseBin" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "WarehouseBin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RawLotBin" (
    "rawLotId" UUID NOT NULL,
    "binId" UUID NOT NULL,

    CONSTRAINT "RawLotBin_pkey" PRIMARY KEY ("rawLotId")
);

-- CreateTable
CREATE TABLE "BatchPackaging" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "batchId" UUID NOT NULL,
    "unitCount" INTEGER NOT NULL,
    "quantityPerUnit" DECIMAL(20,6) NOT NULL,

    CONSTRAINT "BatchPackaging_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockUnitLabel" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "barcode" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "packId" UUID NOT NULL,
    "receiptId" UUID NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "binId" UUID,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "shipmentItemId" UUID,

    CONSTRAINT "StockUnitLabel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseCycleCount" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference" TEXT NOT NULL,
    "rawLotId" UUID,
    "receiptId" UUID,
    "binId" UUID NOT NULL,
    "expectedQuantity" DECIMAL(20,6) NOT NULL,
    "countedQuantity" DECIMAL(20,6),
    "lotVersion" INTEGER NOT NULL,
    "scopeSnapshot" JSONB NOT NULL,
    "observation" JSONB,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdById" UUID NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "WarehouseCycleCount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseCountDecision" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "countId" UUID NOT NULL,
    "decision" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "quantityDelta" DECIMAL(20,6) NOT NULL,
    "valueDelta" DECIMAL(24,6) NOT NULL,
    "inventoryAccountCode" TEXT,
    "journalEntryId" UUID,

    CONSTRAINT "WarehouseCountDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseCommand" (
    "key" UUID NOT NULL,
    "hash" TEXT NOT NULL,
    "result" JSONB NOT NULL,

    CONSTRAINT "WarehouseCommand_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseBin_code_key" ON "WarehouseBin"("code");

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseBin_barcode_key" ON "WarehouseBin"("barcode");

-- CreateIndex
CREATE INDEX "RawLotBin_binId_idx" ON "RawLotBin"("binId");

-- CreateIndex
CREATE UNIQUE INDEX "BatchPackaging_batchId_key" ON "BatchPackaging"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "StockUnitLabel_barcode_key" ON "StockUnitLabel"("barcode");

-- CreateIndex
CREATE INDEX "StockUnitLabel_receiptId_status_idx" ON "StockUnitLabel"("receiptId", "status");

-- CreateIndex
CREATE INDEX "StockUnitLabel_binId_idx" ON "StockUnitLabel"("binId");

-- CreateIndex
CREATE INDEX "StockUnitLabel_shipmentItemId_idx" ON "StockUnitLabel"("shipmentItemId");

-- CreateIndex
CREATE UNIQUE INDEX "StockUnitLabel_packId_sequence_key" ON "StockUnitLabel"("packId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseCycleCount_reference_key" ON "WarehouseCycleCount"("reference");

-- CreateIndex
CREATE INDEX "WarehouseCycleCount_rawLotId_idx" ON "WarehouseCycleCount"("rawLotId");

-- CreateIndex
CREATE INDEX "WarehouseCycleCount_receiptId_idx" ON "WarehouseCycleCount"("receiptId");

-- CreateIndex
CREATE INDEX "WarehouseCycleCount_binId_idx" ON "WarehouseCycleCount"("binId");

-- CreateIndex
CREATE INDEX "WarehouseCycleCount_createdById_idx" ON "WarehouseCycleCount"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseCountDecision_countId_key" ON "WarehouseCountDecision"("countId");

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseCountDecision_journalEntryId_key" ON "WarehouseCountDecision"("journalEntryId");

-- CreateIndex
CREATE INDEX "WarehouseCountDecision_actorId_idx" ON "WarehouseCountDecision"("actorId");

-- AddForeignKey
ALTER TABLE "RawLotBin" ADD CONSTRAINT "RawLotBin_rawLotId_fkey" FOREIGN KEY ("rawLotId") REFERENCES "RawMaterialLot"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "RawLotBin" ADD CONSTRAINT "RawLotBin_binId_fkey" FOREIGN KEY ("binId") REFERENCES "WarehouseBin"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "BatchPackaging" ADD CONSTRAINT "BatchPackaging_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ProductionBatch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockUnitLabel" ADD CONSTRAINT "StockUnitLabel_packId_fkey" FOREIGN KEY ("packId") REFERENCES "BatchPackaging"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockUnitLabel" ADD CONSTRAINT "StockUnitLabel_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "PreDeliveryReceipt"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockUnitLabel" ADD CONSTRAINT "StockUnitLabel_binId_fkey" FOREIGN KEY ("binId") REFERENCES "WarehouseBin"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "StockUnitLabel" ADD CONSTRAINT "StockUnitLabel_shipmentItemId_fkey" FOREIGN KEY ("shipmentItemId") REFERENCES "ShipmentItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WarehouseCycleCount" ADD CONSTRAINT "WarehouseCycleCount_rawLotId_fkey" FOREIGN KEY ("rawLotId") REFERENCES "RawMaterialLot"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WarehouseCycleCount" ADD CONSTRAINT "WarehouseCycleCount_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "PreDeliveryReceipt"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WarehouseCycleCount" ADD CONSTRAINT "WarehouseCycleCount_binId_fkey" FOREIGN KEY ("binId") REFERENCES "WarehouseBin"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WarehouseCycleCount" ADD CONSTRAINT "WarehouseCycleCount_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WarehouseCountDecision" ADD CONSTRAINT "WarehouseCountDecision_countId_fkey" FOREIGN KEY ("countId") REFERENCES "WarehouseCycleCount"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WarehouseCountDecision" ADD CONSTRAINT "WarehouseCountDecision_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "WarehouseCountDecision" ADD CONSTRAINT "WarehouseCountDecision_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "LedgerEntry"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


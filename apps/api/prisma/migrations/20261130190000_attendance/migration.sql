ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'HR';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SUPERVISOR';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'EMPLOYEE';
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'PAYROLL_REVIEWER';

CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT','ABSENT','LATE','EARLY_LEAVE','LEAVE','MISSING_PUNCH','HOLIDAY','CORRECTION_PENDING');
CREATE TYPE "LeaveStatus" AS ENUM ('PENDING','APPROVED','REJECTED');
CREATE TYPE "OvertimeStatus" AS ENUM ('PENDING','APPROVED','REJECTED');
CREATE TYPE "CorrectionStatus" AS ENUM ('PENDING','APPROVED','REJECTED');

CREATE TABLE "Employee" ("id" UUID NOT NULL DEFAULT gen_random_uuid(),"createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMPTZ(6) NOT NULL,"employeeCode" TEXT NOT NULL,"displayName" TEXT NOT NULL,"department" TEXT NOT NULL,"timezone" TEXT NOT NULL,"active" BOOLEAN NOT NULL DEFAULT true,"userId" UUID,CONSTRAINT "Employee_pkey" PRIMARY KEY ("id"),CONSTRAINT "Employee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE RESTRICT);
CREATE UNIQUE INDEX "Employee_employeeCode_key" ON "Employee"("employeeCode");
CREATE UNIQUE INDEX "Employee_userId_key" ON "Employee"("userId");
CREATE UNIQUE INDEX "Employee_userId_key" ON "Employee"("userId");
CREATE INDEX "Employee_department_active_idx" ON "Employee"("department","active");

CREATE TABLE "WorkShift" ("id" UUID NOT NULL DEFAULT gen_random_uuid(),"createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMPTZ(6) NOT NULL,"name" TEXT NOT NULL,"timezone" TEXT NOT NULL,"startTime" TEXT NOT NULL,"endTime" TEXT NOT NULL,"crossesMidnight" BOOLEAN NOT NULL,"lateGraceMinutes" INTEGER NOT NULL,"active" BOOLEAN NOT NULL DEFAULT true,CONSTRAINT "WorkShift_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "WorkShift_name_key" ON "WorkShift"("name");

CREATE TABLE "AttendanceRecord" ("id" UUID NOT NULL DEFAULT gen_random_uuid(),"createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMPTZ(6) NOT NULL,"employeeId" UUID NOT NULL,"shiftId" UUID,"date" TEXT NOT NULL,"checkInAt" TIMESTAMPTZ(6),"checkOutAt" TIMESTAMPTZ(6),"status" "AttendanceStatus" NOT NULL,"missingPunch" BOOLEAN NOT NULL DEFAULT false,"latenessMinutes" INTEGER NOT NULL DEFAULT 0,"source" TEXT NOT NULL,"sourceReference" TEXT NOT NULL,"reviewedAt" TIMESTAMPTZ(6),"reviewedById" UUID,CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id"),CONSTRAINT "AttendanceRecord_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,CONSTRAINT "AttendanceRecord_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "WorkShift"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,CONSTRAINT "AttendanceRecord_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT);
CREATE UNIQUE INDEX "AttendanceRecord_employeeId_date_sourceReference_key" ON "AttendanceRecord"("employeeId","date","sourceReference");
CREATE INDEX "AttendanceRecord_date_status_idx" ON "AttendanceRecord"("date","status");
CREATE INDEX "AttendanceRecord_employeeId_date_idx" ON "AttendanceRecord"("employeeId","date");

CREATE TABLE "AttendanceCorrection" ("id" UUID NOT NULL DEFAULT gen_random_uuid(),"createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,"recordId" UUID NOT NULL,"employeeId" UUID NOT NULL,"requestedById" UUID NOT NULL,"priorCheckInAt" TIMESTAMPTZ(6),"priorCheckOutAt" TIMESTAMPTZ(6),"requestedCheckInAt" TIMESTAMPTZ(6),"requestedCheckOutAt" TIMESTAMPTZ(6),"reason" TEXT NOT NULL,"status" "CorrectionStatus" NOT NULL DEFAULT 'PENDING',"decidedById" UUID,"decidedAt" TIMESTAMPTZ(6),"decisionReason" TEXT,CONSTRAINT "AttendanceCorrection_pkey" PRIMARY KEY ("id"),CONSTRAINT "AttendanceCorrection_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "AttendanceRecord"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,CONSTRAINT "AttendanceCorrection_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,CONSTRAINT "AttendanceCorrection_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,CONSTRAINT "AttendanceCorrection_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT);
CREATE INDEX "AttendanceCorrection_employeeId_status_idx" ON "AttendanceCorrection"("employeeId","status");

CREATE TABLE "LeaveRequest" ("id" UUID NOT NULL DEFAULT gen_random_uuid(),"createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,"employeeId" UUID NOT NULL,"fromDate" TEXT NOT NULL,"toDate" TEXT NOT NULL,"reason" TEXT NOT NULL,"status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',"requestedById" UUID NOT NULL,"decidedById" UUID,"decidedAt" TIMESTAMPTZ(6),"decisionReason" TEXT,CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id"),CONSTRAINT "LeaveRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,CONSTRAINT "LeaveRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,CONSTRAINT "LeaveRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT);
CREATE INDEX "LeaveRequest_employeeId_status_fromDate_idx" ON "LeaveRequest"("employeeId","status","fromDate");

CREATE TABLE "OvertimeRequest" ("id" UUID NOT NULL DEFAULT gen_random_uuid(),"createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,"employeeId" UUID NOT NULL,"date" TEXT NOT NULL,"minutes" INTEGER NOT NULL,"reason" TEXT NOT NULL,"status" "OvertimeStatus" NOT NULL DEFAULT 'PENDING',"requestedById" UUID NOT NULL,"decidedById" UUID,"decidedAt" TIMESTAMPTZ(6),"decisionReason" TEXT,CONSTRAINT "OvertimeRequest_pkey" PRIMARY KEY ("id"),CONSTRAINT "OvertimeRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,CONSTRAINT "OvertimeRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,CONSTRAINT "OvertimeRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT);
CREATE INDEX "OvertimeRequest_employeeId_status_date_idx" ON "OvertimeRequest"("employeeId","status","date");

CREATE TABLE "PublicHoliday" ("id" UUID NOT NULL DEFAULT gen_random_uuid(),"date" TEXT NOT NULL,"timezone" TEXT NOT NULL,"name" TEXT NOT NULL,CONSTRAINT "PublicHoliday_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PublicHoliday_date_timezone_key" ON "PublicHoliday"("date","timezone");

CREATE TABLE "AttendanceImport" ("id" UUID NOT NULL DEFAULT gen_random_uuid(),"createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,"actorId" UUID NOT NULL,"filename" TEXT NOT NULL,"sourceFormat" TEXT NOT NULL,"status" TEXT NOT NULL,"mapping" JSONB NOT NULL,"preview" JSONB NOT NULL,"deduplicatedCount" INTEGER NOT NULL DEFAULT 0,"rejectedCount" INTEGER NOT NULL DEFAULT 0,CONSTRAINT "AttendanceImport_pkey" PRIMARY KEY ("id"),CONSTRAINT "AttendanceImport_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT);
CREATE INDEX "AttendanceImport_actorId_createdAt_idx" ON "AttendanceImport"("actorId","createdAt");

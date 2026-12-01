-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('COMPLETED', 'SKIPPED');

-- CreateTable
CREATE TABLE "guest_registrations" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "status" "RegistrationStatus" NOT NULL,
    "nationality" TEXT,
    "idType" TEXT,
    "idNumber" TEXT,
    "details" JSONB NOT NULL DEFAULT '{}',
    "skipReason" TEXT,
    "completedById" TEXT,
    "skippedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "guest_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "register_extra_guests" (
    "id" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nationality" TEXT,
    "idType" TEXT,
    "idNumber" TEXT,
    "details" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "register_extra_guests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "register_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "retentionMonths" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "register_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "guest_registrations_reservationId_key" ON "guest_registrations"("reservationId");

-- CreateIndex
CREATE INDEX "guest_registrations_guestId_idx" ON "guest_registrations"("guestId");

-- CreateIndex
CREATE INDEX "guest_registrations_createdAt_idx" ON "guest_registrations"("createdAt");

-- CreateIndex
CREATE INDEX "register_extra_guests_registrationId_idx" ON "register_extra_guests"("registrationId");

-- CreateIndex
CREATE INDEX "register_extra_guests_bookingId_idx" ON "register_extra_guests"("bookingId");

-- AddForeignKey
ALTER TABLE "guest_registrations" ADD CONSTRAINT "guest_registrations_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_registrations" ADD CONSTRAINT "guest_registrations_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "guests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_registrations" ADD CONSTRAINT "guest_registrations_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_registrations" ADD CONSTRAINT "guest_registrations_skippedById_fkey" FOREIGN KEY ("skippedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "register_extra_guests" ADD CONSTRAINT "register_extra_guests_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "guest_registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "register_extra_guests" ADD CONSTRAINT "register_extra_guests_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Single-row settings table, like business_info.
ALTER TABLE "register_settings" ADD CONSTRAINT "register_settings_single_row" CHECK ("id" = 1);
-- A retention period, when set, is a positive number of months.
ALTER TABLE "register_settings" ADD CONSTRAINT "register_settings_retention_positive" CHECK ("retentionMonths" IS NULL OR "retentionMonths" > 0);

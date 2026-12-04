-- ZMRRE-114 REMOVAL BLOCK for the ZMRRE-89 SEED scale seed (Practice only, account 2cc7edbb-7e9b-4c94-9782-10f27e7c4bd7).
-- Run in this order, as one request. Seed invoices are numbered, so the invoice guard trigger is disabled for the
-- delete only (owner role in the SQL console) and re-enabled in the same request.
delete from payments where notes = 'ZMRRE-89 SEED';
alter table invoices disable trigger invoices_guard;
delete from invoices where notes = 'ZMRRE-89 SEED';
alter table invoices enable trigger invoices_guard;
delete from lease_billing_terms where lease_id in (select id from leases where property_id in (select id from properties where name like 'ZMRRE-89 SEED %'));
delete from leases where property_id in (select id from properties where name like 'ZMRRE-89 SEED %');
delete from units where property_id in (select id from properties where name like 'ZMRRE-89 SEED %');
delete from properties where name like 'ZMRRE-89 SEED %';
-- Also removes (older seed, rent log tables): delete from rent_payments / rent_messages / rent_month_status_legacy where source_note = 'ZMRRE-89 SEED fictional';

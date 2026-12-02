-- Combustible: el impuesto específico (Ley 18.502) no forma parte de la base del IVA.
-- Con la opción FUEL el IVA se calcula sobre (total − impuesto específico) y el impuesto queda registrado aparte.
IF COL_LENGTH('dbo.Expense','SpecificTaxAmount') IS NULL
  ALTER TABLE dbo.Expense ADD SpecificTaxAmount decimal(18,0) NOT NULL CONSTRAINT DF_Expense_SpecificTax DEFAULT 0
    CONSTRAINT CK_Expense_SpecificTax CHECK(SpecificTaxAmount>=0);
GO
IF EXISTS(SELECT 1 FROM sys.check_constraints WHERE name=N'CK_Expense_VatSource')
  ALTER TABLE dbo.Expense DROP CONSTRAINT CK_Expense_VatSource;
GO
ALTER TABLE dbo.Expense ADD CONSTRAINT CK_Expense_VatSource CHECK(VatSource IN(N'CALCULATED',N'RECEIPT',N'EXEMPT',N'NOT_STATED',N'FUEL'));
GO
-- Combustible propone la regla nueva. Las boletas existentes conservan sus montos.
UPDATE dbo.ExpenseType SET VatDefault=N'FUEL' WHERE Name=N'COMBUSTIBLE' AND VatDefault=N'NOT_STATED';

import exceljs from 'exceljs';

const { Workbook } = exceljs;
const workbook = new Workbook();
await workbook.xlsx.readFile(process.env.DUMP_FILE);

const procurement = workbook.getWorksheet('Schedule MOS & Pengadaan');
console.log('--- Pengadaan rows 5-14 (semua kolom) ---');
for (let rowNumber = 5; rowNumber <= 14; rowNumber += 1) {
  const row = procurement.getRow(rowNumber);
  const values = [];
  for (let column = 1; column <= 22; column += 1) {
    const value = row.getCell(column).value;
    if (value === null || value === undefined) continue;
    values.push(`${column}:${String(value)}`);
  }
  console.log(`r${rowNumber} | ${values.join(' | ')}`);
}

const summary = workbook.getWorksheet('Ringkasan & Kontrak');
console.log('--- Ringkasan rows 4-43 (kolom 1,3,4,8) ---');
for (let rowNumber = 4; rowNumber <= summary.rowCount; rowNumber += 1) {
  const row = summary.getRow(rowNumber);
  const values = [1, 3, 4, 8].map((column) => {
    const value = row.getCell(column).value;
    return `${column}:${value === null || value === undefined ? '' : String(value)}`;
  });
  console.log(`r${rowNumber} | ${values.join(' | ')}`);
}

import { escapeCsvCell } from './csv.util';

describe('escapeCsvCell (CSV Formula Injection protection)', () => {
  it('should neutralize dangerous formula prefixes (=, +, -, @, tab, CR) and quote cells', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe(`"'=SUM(A1:A2)"`);
    expect(escapeCsvCell('+1+1')).toBe(`"'+1+1"`);
    expect(escapeCsvCell('-cmd|calc')).toBe(`"'-cmd|calc"`);
    expect(escapeCsvCell('@SUM(1,2)')).toBe(`"'@SUM(1,2)"`);
    expect(escapeCsvCell('\t=1+1')).toBe(`"'\t=1+1"`);
    expect(escapeCsvCell('\r=1+1')).toBe(`"'\r=1+1"`);
  });

  it('should double-escape inner quotes and handle null/undefined', () => {
    expect(escapeCsvCell('Aluno "Teste"')).toBe(`"Aluno ""Teste"""`);
    expect(escapeCsvCell(null)).toBe(`""`);
    expect(escapeCsvCell(undefined)).toBe(`""`);
    expect(escapeCsvCell('Nome Normal')).toBe(`"Nome Normal"`);
  });
});

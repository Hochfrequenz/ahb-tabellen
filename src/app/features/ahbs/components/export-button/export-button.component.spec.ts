import { ExportButtonComponent } from './export-button.component';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AhbService } from '../../../../core/api/services/ahb.service';
import { of, throwError } from 'rxjs';

describe('ExportButtonComponent', () => {
  let fixture: ComponentFixture<ExportButtonComponent>;
  let el: HTMLElement;
  let downloads: { name: string; blob: Blob }[];
  const json = { meta: { pruefidentifikator: '11001' }, lines: [{ name: 'Größe' }] };
  const service = {
    getAhb$VndOpenxmlformatsOfficedocumentSpreadsheetmlSheet: jest.fn(),
    getAhb$Csv: jest.fn(),
    getAhb$Json: jest.fn(),
  };
  const params = (format: string) => ({ 'format-version': 'FV2410', pruefi: '11001', format });

  const primary = () => el.querySelector('button') as HTMLButtonElement;
  const toggle = () => el.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement;
  const items = () => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  const click = async (element: HTMLElement) => {
    element.click();
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    downloads = [];
    let blob: Blob;
    window.URL.createObjectURL = jest.fn(b => {
      blob = b as Blob;
      return 'blob:x';
    });
    window.URL.revokeObjectURL = jest.fn();
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      downloads.push({ name: this.download, blob });
    });
    service.getAhb$VndOpenxmlformatsOfficedocumentSpreadsheetmlSheet
      .mockReset()
      .mockReturnValue(of(new Blob(['xlsx'])));
    service.getAhb$Csv.mockReset().mockReturnValue(of(new Blob(['csv'])));
    service.getAhb$Json.mockReset().mockReturnValue(of(json));

    await TestBed.configureTestingModule({
      imports: [ExportButtonComponent],
      providers: [{ provide: AhbService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(ExportButtonComponent);
    fixture.componentRef.setInput('formatVersion', 'FV2410');
    fixture.componentRef.setInput('pruefi', '11001');
    fixture.detectChanges();
    el = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    fixture.destroy();
    jest.restoreAllMocks();
  });

  it('exports XLSX on a click on the button, without opening the menu', async () => {
    expect(primary().textContent!.trim()).toBe('Export XLSX');
    await click(primary());
    expect(service.getAhb$VndOpenxmlformatsOfficedocumentSpreadsheetmlSheet).toHaveBeenCalledWith(
      params('xlsx')
    );
    expect(downloads.map(d => d.name)).toEqual(['AHB_FV2410_11001.xlsx']);
    expect(items()).toHaveLength(0);
  });

  it('offers XLSX, CSV and JSON in a menu with a named toggle', async () => {
    expect(toggle().getAttribute('aria-label')).toBe('Exportformat wählen');
    await click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(items().map(i => i.textContent!.trim())).toEqual([
      'Als XLSX exportieren',
      'Als CSV exportieren',
      'Als JSON exportieren',
    ]);
  });

  it.each([
    [0, 'xlsx', 'xlsx'],
    [1, 'csv', 'csv'],
  ])('downloads menu entry %i as %s', async (index, format, content) => {
    await click(toggle());
    await click(items()[index]!);
    expect(downloads.map(d => d.name)).toEqual([`AHB_FV2410_11001.${format}`]);
    expect(await text(downloads[0]!.blob)).toBe(content);
  });

  it('downloads JSON as the server returns it', async () => {
    await click(toggle());
    await click(items()[2]!);
    expect(service.getAhb$Json).toHaveBeenCalledWith(params('json'));
    expect(downloads.map(d => d.name)).toEqual(['AHB_FV2410_11001.json']);
    expect(JSON.parse(await text(downloads[0]!.blob))).toEqual(json);
  });

  it('downloads nothing when the export fails', async () => {
    service.getAhb$Csv.mockReturnValue(throwError(() => new Error('500')));
    await expect(fixture.componentInstance.export('csv')).rejects.toThrow('500');
    expect(downloads).toEqual([]);
  });

  // jsdom's Blob has no text()
  function text(blob: Blob): Promise<string> {
    return new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blob);
    });
  }
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FooterComponent } from './footer.component';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';

describe('FooterComponent', () => {
  let component: FooterComponent;
  let fixture: ComponentFixture<FooterComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FooterComponent],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(FooterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('ends the centred line with MCP, GitHub, Datenschutz, Impressum', () => {
    const links = Array.from(
      fixture.nativeElement.querySelectorAll('p a') as NodeListOf<HTMLElement>
    ).map(a => a.textContent?.trim());
    expect(links.slice(-4)).toEqual(['MCP', 'GitHub', 'Datenschutz', 'Impressum']);
  });
});

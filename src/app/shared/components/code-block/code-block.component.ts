import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CopyButtonComponent } from '../copy-button/copy-button.component';

/** Code block: long lines scroll inside the block; the copy button sits beside the scroll area. */
@Component({
  selector: 'app-code-block',
  standalone: true,
  imports: [CopyButtonComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div
      class="mt-1 flex items-start gap-2 rounded-lg bg-hf-weiss-rose border border-hf-grell-rose p-2">
      <pre
        class="min-w-0 flex-1 overflow-x-auto px-1 py-1 font-mono text-xs"
        tabindex="0"><code>{{ text() }}</code></pre>
      <app-copy-button [text]="text()" />
    </div>
  `,
})
export class CodeBlockComponent {
  readonly text = input.required<string>();
}

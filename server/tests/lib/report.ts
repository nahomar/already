/**
 * Test reporter — pretty section headers, pass/fail, final summary.
 */

const COLORS = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
};

export interface TestResult {
  section: string;
  name: string;
  status: 'pass' | 'fail' | 'skip';
  durationMs: number;
  error?: string;
  context?: Record<string, unknown>;
}

class Reporter {
  private results: TestResult[] = [];
  private currentSection = '';

  section(name: string): void {
    this.currentSection = name;
    process.stdout.write(
      `\n${COLORS.bold}${COLORS.cyan}━━ ${name} ${'━'.repeat(Math.max(0, 60 - name.length - 4))}${COLORS.reset}\n`
    );
  }

  async test(name: string, fn: () => Promise<void>): Promise<void> {
    const started = Date.now();
    const indent = '  ';
    process.stdout.write(`${indent}${COLORS.dim}⋯${COLORS.reset} ${name}`);

    try {
      await fn();
      const durationMs = Date.now() - started;
      process.stdout.write(
        `\r${indent}${COLORS.green}✓${COLORS.reset} ${name} ${COLORS.gray}(${durationMs}ms)${COLORS.reset}\n`
      );
      this.results.push({ section: this.currentSection, name, status: 'pass', durationMs });
    } catch (err: any) {
      const durationMs = Date.now() - started;
      process.stdout.write(
        `\r${indent}${COLORS.red}✗${COLORS.reset} ${name} ${COLORS.gray}(${durationMs}ms)${COLORS.reset}\n`
      );
      process.stdout.write(`${indent}  ${COLORS.red}${err?.message ?? err}${COLORS.reset}\n`);
      if (err?.context && Object.keys(err.context).length > 0) {
        process.stdout.write(
          `${indent}  ${COLORS.gray}${JSON.stringify(err.context).substring(0, 200)}${COLORS.reset}\n`
        );
      }
      this.results.push({
        section: this.currentSection,
        name,
        status: 'fail',
        durationMs,
        error: err?.message ?? String(err),
        context: err?.context,
      });
    }
  }

  skip(name: string, reason: string): void {
    const indent = '  ';
    process.stdout.write(
      `${indent}${COLORS.yellow}○${COLORS.reset} ${name} ${COLORS.gray}(skipped: ${reason})${COLORS.reset}\n`
    );
    this.results.push({
      section: this.currentSection,
      name,
      status: 'skip',
      durationMs: 0,
      error: reason,
    });
  }

  summary(): { passed: number; failed: number; skipped: number; totalMs: number } {
    const passed = this.results.filter(r => r.status === 'pass').length;
    const failed = this.results.filter(r => r.status === 'fail').length;
    const skipped = this.results.filter(r => r.status === 'skip').length;
    const totalMs = this.results.reduce((acc, r) => acc + r.durationMs, 0);

    const line = '━'.repeat(60);
    process.stdout.write(`\n${COLORS.bold}${line}${COLORS.reset}\n`);
    process.stdout.write(
      `${COLORS.bold}Summary:${COLORS.reset} ${COLORS.green}${passed} passed${COLORS.reset}` +
      ` · ${COLORS.red}${failed} failed${COLORS.reset}` +
      ` · ${COLORS.yellow}${skipped} skipped${COLORS.reset}` +
      ` · ${COLORS.gray}${totalMs}ms${COLORS.reset}\n`
    );

    if (failed > 0) {
      process.stdout.write(`\n${COLORS.red}${COLORS.bold}FAILURES:${COLORS.reset}\n`);
      for (const r of this.results.filter(f => f.status === 'fail')) {
        process.stdout.write(`  ${COLORS.red}·${COLORS.reset} [${r.section}] ${r.name}\n`);
        process.stdout.write(`    ${COLORS.gray}${r.error}${COLORS.reset}\n`);
      }
    }
    process.stdout.write('\n');

    return { passed, failed, skipped, totalMs };
  }

  exitCode(): number {
    return this.results.some(r => r.status === 'fail') ? 1 : 0;
  }
}

export const reporter = new Reporter();

export type Severity = 'critical' | 'high' | 'medium';

interface SecretRule {
  id: string;
  description: string;
  severity: Severity;
  regex: RegExp;
  valueGroup?: number;
  placeholderCheck?: boolean;
}

const RULES: SecretRule[] = [
  {
    id: 'private-key-pem',
    description: 'Private key block header',
    severity: 'critical',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/g,
  },
  {
    id: 'aws-access-key-id',
    description: 'AWS Access Key ID (AKIA/ASIA)',
    severity: 'critical',
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    placeholderCheck: true,
  },
  {
    id: 'github-token',
    description: 'GitHub personal access token or OAuth token',
    severity: 'critical',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,255}\b|\bgithub_pat_[A-Za-z0-9_]{22,255}\b/g,
  },
  {
    id: 'openai-api-key',
    description: 'OpenAI API key',
    severity: 'critical',
    regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g,
    placeholderCheck: true,
  },
  {
    id: 'anthropic-api-key',
    description: 'Anthropic Claude API key',
    severity: 'critical',
    regex: /\bsk-ant-(?:api03-)?[A-Za-z0-9_-]{20,}\b/g,
    placeholderCheck: true,
  },
  {
    id: 'stripe-live-secret-key',
    description: 'Stripe live secret or restricted key',
    severity: 'critical',
    regex: /\b(?:sk|rk)_live_[0-9A-Za-z]{16,}\b/g,
    placeholderCheck: true,
  },
  {
    id: 'google-api-key',
    description: 'Google Cloud / Gemini API key',
    severity: 'high',
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/g,
  },
  {
    id: 'slack-token',
    description: 'Slack API token',
    severity: 'high',
    regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
  },
  {
    id: 'telegram-bot-token',
    description: 'Telegram Bot API token',
    severity: 'high',
    regex: /\b\d{8,10}:AAH[A-Za-z0-9_-]{33}\b/g,
  },
  {
    id: 'database-url-with-password',
    description: 'Database connection string containing credentials',
    severity: 'high',
    regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|mariadb):\/\/([^\s:/@]+):([^\s@]+)@([^\s'"`]+)/g,
    valueGroup: 2,
    placeholderCheck: true,
  },
  {
    id: 'json-web-token',
    description: 'JSON Web Token (potential credential leak)',
    severity: 'medium',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  },
  {
    id: 'generic-credential-assignment',
    description: 'Hardcoded credential assignment (api_key / secret / token / password)',
    severity: 'high',
    regex: /(?:api[_-]?key|api[_-]?secret|access[_-]?token|auth[_-]?token|client[_-]?secret|password|passwd)\s*[:=]\s*['"]([^'"\r\n]{10,})['"]/gi,
    valueGroup: 1,
    placeholderCheck: true,
  },
];

const PLACEHOLDER_HINTS = [
  'your_', 'your-', 'example', 'sample', 'dummy', 'placeholder', 'changeme', 'change-me',
  'redacted', 'xxxx', '****', '<token', '<api', '<secret', 'insert_', 'replace_', 'foo_bar', 'abcdef123456',
];

function isPlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  return PLACEHOLDER_HINTS.some((hint) => lower.includes(hint));
}

export interface SecretFinding {
  ruleId: string;
  description: string;
  severity: Severity;
  line: number;
  column: number;
  preview: string;
  secretLength: number;
  fingerprint: string;
}

function maskPreview(secret: string): string {
  const prefix = secret.slice(0, 4);
  return `${prefix}${'•'.repeat(8)}… [redacted, ${secret.length} chars]`;
}

export function scanSecrets(content: string, maxFindings = 200) {
  const accepted: Array<{ start: number; end: number; rule: SecretRule; raw: string }> = [];

  for (const rule of RULES) {
    const re = new RegExp(rule.regex.source, rule.regex.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      const group = rule.valueGroup ?? 0;
      const value = m[group];
      if (!value) continue;
      const offsetInMatch = group > 0 ? m[0].indexOf(value) : 0;
      const start = m.index + offsetInMatch;
      const end = start + value.length;

      if (rule.placeholderCheck && isPlaceholder(value)) continue;
      if (accepted.some((a) => start < a.end && end > a.start)) continue;

      accepted.push({ start, end, rule, raw: value });
      if (accepted.length >= maxFindings) break;
    }
    if (accepted.length >= maxFindings) break;
  }

  accepted.sort((a, b) => a.start - b.start);

  const lineStarts = [0];
  for (let i = 0; i < content.length; i++) {
    if (content[i] === '\n') lineStarts.push(i + 1);
  }

  const findings: SecretFinding[] = accepted.map((a, idx) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (lineStarts[mid] <= a.start) lo = mid;
      else hi = mid - 1;
    }
    const line = lo + 1;
    const column = a.start - lineStarts[lo] + 1;
    return {
      ruleId: a.rule.id,
      description: a.rule.description,
      severity: a.rule.severity,
      line,
      column,
      preview: maskPreview(a.raw),
      secretLength: a.raw.length,
      fingerprint: `${a.rule.id}:${line}:${idx + 1}`,
    };
  });

  let redacted = '';
  let cursor = 0;
  for (const a of accepted) {
    redacted += content.slice(cursor, a.start) + `[REDACTED:${a.rule.id}]`;
    cursor = a.end;
  }
  redacted += content.slice(cursor);

  const bySeverity = {
    critical: findings.filter((f) => f.severity === 'critical').length,
    high: findings.filter((f) => f.severity === 'high').length,
    medium: findings.filter((f) => f.severity === 'medium').length,
  };

  return {
    clean: findings.length === 0,
    findingsCount: findings.length,
    bySeverity,
    findings,
    redacted,
  };
}

export function toSarif(result: ReturnType<typeof scanSecrets>, toolName = 'devtools-id') {
  const rulesMap = new Map<string, SecretRule>();
  for (const r of RULES) rulesMap.set(r.id, r);
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: toolName,
            informationUri: 'https://github.com/Ditthtzyriness/devtools-id',
            version: '1.0.0',
            rules: [...rulesMap.values()].map((r) => ({
              id: r.id,
              shortDescription: { text: r.description },
              defaultConfiguration: {
                level: r.severity === 'critical' || r.severity === 'high' ? 'error' : 'warning',
              },
            })),
          },
        },
        results: result.findings.map((f) => ({
          ruleId: f.ruleId,
          level: f.severity === 'critical' || f.severity === 'high' ? 'error' : 'warning',
          message: { text: `${f.description} (${f.preview})` },
          partialFingerprints: { primaryLocationLineHash: f.fingerprint },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: 'stdin' },
                region: { startLine: f.line, startColumn: f.column },
              },
            },
          ],
        })),
      },
    ],
  };
}

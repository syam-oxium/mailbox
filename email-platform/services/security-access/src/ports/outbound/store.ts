import type { TwoStepPolicy } from '../../domain/two-step';
import type { DlpRule } from '../../domain/dlp';
import type {
  ProtocolAccessPolicy,
  ContextAwareAccessPolicy,
} from '../../domain/access-governance';
import type { SafetySettings, CsePolicy, TlsPolicy } from '../../domain/transport-security';

export interface SecurityConfig {
  twoStep: TwoStepPolicy;
  dlpRules: DlpRule[];
  protocolAccess: ProtocolAccessPolicy;
  contextAccess: ContextAwareAccessPolicy;
  safety: SafetySettings;
  cse: CsePolicy;
  tls: TlsPolicy;
}

export interface SecurityConfigStore {
  get(): Promise<SecurityConfig>;
  set(config: SecurityConfig): Promise<void>;
}

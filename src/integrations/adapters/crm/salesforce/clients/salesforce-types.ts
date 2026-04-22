import type { Connection } from '@jsforce/jsforce-node';

/**
 * Credentials bundle consumed by clients. Provider-specific fields
 * (`instanceUrl`, optional `refreshToken`) live on `CrmCredentials`
 * in ports/crm.port.ts; this alias narrows the shape to what SFDC
 * clients actually need at call time.
 */
export interface SalesforceCredentials {
  accessToken: string;
  instanceUrl: string;
  apiVersion?: string;
}

/**
 * Factory used by both clients to materialize a jsforce `Connection`.
 *
 * Injected through the constructor so tests can supply a fake without
 * hitting the network. Production callers use the default factory.
 */
export type ConnectionFactory = (creds: SalesforceCredentials) => Connection;

/** Re-exports from jsforce that adapter code may consume without depending on jsforce directly. */
export type {
  DescribeSObjectResult,
  DescribeGlobalResult,
  Field as SalesforceFieldDescriptor,
  Record as SalesforceRecord,
  SaveResult as SalesforceSaveResult,
} from '@jsforce/jsforce-node';

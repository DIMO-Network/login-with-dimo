import { DimoSDKModes } from '@enums/index';
import type { TransactionReceipt } from './transaction.types';
import { EventHandlers } from './auth.types';

export interface MessageData {
  eventType: string;
  token?: string;
  walletAddress?: string;
  email?: string;
  mode?: DimoSDKModes;
  transactionHash?: string;
  transactionReceipt?: TransactionReceipt;
  sharedVehicles?: string[];
  revokedVehicles?: string[];
  extendedVehicles?: string[];
  accountGranted?: boolean;
  message?: string;
  signature?: `0x${string}`;
  signer?: `0x${string}`;
  clientId?: string;
  tokenId?: number;
  privateKey?: `0x${string}`;
  signInCode?: string;
  dimoState?: string;
  grants?: string[];
}

export interface MessageHandlerConfig {
  target: Window | null | undefined;
  origin: string;
  mode: DimoSDKModes;
  /** Called once when the listener stops, whatever the reason. */
  onStop?: () => void;
}

export type EventHandler = (
  data: MessageData,
  handlers: EventHandlers,
  extraData: Record<string, unknown>
) => void;

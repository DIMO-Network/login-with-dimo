import React, { type CSSProperties, type FC } from 'react';

import { popupAuth } from '@auth/popupAuth';
import { redirectAuth } from '@auth/redirectAuth';
import { getDimoConfig } from '../config/sdkConfig';
import { EntryState, DimoSDKModes } from '@enums/index';
import '../styles/BaseDimoButton.css';
import { useDimoAuthState, useDimoAuthUpdater } from '@auth/context/DimoAuthContext';
import {
  AppSignInParams,
  BaseButtonProps,
  LoginButtonProps,
  AuthPayload,
  DimoActionPayload,
} from '@dimo-types/index';
import { isLoggedOut } from '@storage/storageManager';
import { getDimoLoginUrl } from '../utils/url';
import { cleanLoginHint, resolvePrompt } from '@utils/prompt';
import { readableTextOn } from '@utils/colorContrast';

/**
 * Resolved brand passed by each wrapper to BaseDimoButton.
 *   `name`         drives the auth label ("Sign in with {name}").
 *   `logoURI`      replaces the hardcoded DIMO mark inside the button.
 *   `primaryColor` (#RRGGBB) recolors the button bg + border + label; label
 *                  text contrast is picked automatically.
 *
 * Each field is nullable so the default DIMO chrome renders when no OEM is
 * linked to the dev license.
 */
export interface ResolvedBrand {
  name: string | null;
  logoURI: string | null;
  iconURI: string | null;
  primaryColor: string | null;
}

/**
 * Builds the inline style override for the button when a brand color is set.
 * The default CSS reads from these custom properties with fallback values, so
 * an empty object cleanly leaves the DIMO defaults in place.
 */
const brandButtonStyle = (color: string | null | undefined): CSSProperties => {
  if (!color) return {};
  return {
    ['--dimo-btn-bg' as string]: color,
    ['--dimo-btn-border' as string]: color,
    ['--dimo-btn-text' as string]: readableTextOn(color),
  };
};

interface BaseDimoButtonOptions extends BaseButtonProps, AppSignInParams {
  buttonLabel: (authenticated: boolean) => string;
  entryState: EntryState;
  disableIfAuthenticated?: boolean;
  payload: DimoActionPayload;
  brand?: ResolvedBrand;
}

type BaseDimoButtonProps = BaseDimoButtonOptions & LoginButtonProps;

export const BaseDimoButton: FC<BaseDimoButtonProps> = ({
  mode,
  entryState,
  onSuccess,
  onError,
  buttonLabel,
  disableIfAuthenticated = false,
  altTitle = false,
  payload,
  brand,
  language,
  emailRequest,
  prompt,
  loginHint,
  jkt,
  dimoState,
}) => {
  const { clientId, redirectUri, apiKey, environment, options } =
    getDimoConfig();
  const resolvedEmailRequest =
    emailRequest ??
    options?.emailRequest ??
    (options?.forceEmail ? 'required' : undefined);

  const { isAuthenticated } = useDimoAuthState();
  const { setAuthenticated } = useDimoAuthUpdater();

  const dimoLogin = getDimoLoginUrl(environment!);

  // Brand logo/color is NOT propagated to the auth popup — the popup at
  // login.dimo.org fetches its own brand record from console-api.dimo.org,
  // keeping the trust boundary on the dimo.org domain. We forward only the
  // brand *name* so the popup keys its lookup on `clientId + brandName`
  // instead of `clientId` alone, themeing to the same brand the button picked
  // rather than the license default. The name is clientId-scoped server-side,
  // so it can't select a brand the license doesn't own.
  const basePayload: AuthPayload = {
    entryState,
    onSuccess,
    onError,
    setAuthenticated,
    altTitle,
    dimoLogin,
    clientId,
    redirectUri,
    apiKey,
    brandName: brand?.name ?? undefined,
    // The button's choice, else the SDK option; `forceEmail` means required.
    emailRequest: resolvedEmailRequest,
    forceEmail: resolvedEmailRequest === 'required',
    tosUrl: options?.tosUrl,
    privacyPolicyUrl: options?.privacyPolicyUrl,
    language: language ?? options?.language,
    loginHint: cleanLoginHint(loginHint),
    responseMode: options?.redirectResponseMode,
    jkt,
    dimoState,
  };

  const handleButtonClick = () => {
    // Resolved at click time; the logged-out marker is cleared only when a
    // login stores a token, not here.
    const clickPayload: AuthPayload = {
      ...basePayload,
      prompt: resolvePrompt(prompt, entryState, isLoggedOut()),
    };
    switch (mode) {
      case DimoSDKModes.POPUP:
        popupAuth(clickPayload, payload);
        break;
      case DimoSDKModes.REDIRECT:
        redirectAuth(clickPayload, payload);
        break;
      default:
        console.error('Unsupported mode for button click');
    }
  };

  // When the OEM has picked a brand color, the SVG DIMO mark needs to use the
  // contrasting text color (black/white) too — otherwise a hardcoded black
  // path on a dark brand bg becomes invisible. Image logos pass through
  // unchanged; they're assumed pre-styled by the OEM.
  const svgFill = brand?.primaryColor ? readableTextOn(brand.primaryColor) : 'black';

  // Rendered inside the app's DimoAuthProvider (the hooks above need it); a
  // provider of its own here would handle every login return a second time.
  return (
    <div>
      <button
        className="custom-button"
        style={brandButtonStyle(brand?.primaryColor)}
        disabled={isAuthenticated && disableIfAuthenticated}
        onClick={handleButtonClick}
      >
        {brand?.logoURI ? (
          <img
            className="button-icon"
            src={brand.logoURI}
            alt={brand.name ? `${brand.name} logo` : 'OEM logo'}
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
          />
        ) : (
          <svg
            width="20"
            height="18"
            viewBox="0 0 20 18"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M0 13.0041H11.077C13.4042 13.0041 15.2272 11.2785 15.2272 9.07558C15.2272 6.87266 13.3665 4.99755 11.0787 4.99755H5.4982C4.97342 4.99755 4.54296 5.42387 4.54296 5.9436V11.8169H0V5.75847C0 2.85918 2.3821 0.5 5.30955 0.5H11.3102C16.1019 0.5 20 4.34704 20 9.07388C20 13.8007 16.1825 17.5 11.3102 17.5H0V13.0024V13.0041Z"
              fill={svgFill}
            />
          </svg>
        )}
        <span className="button-label">{buttonLabel(isAuthenticated)}</span>
      </button>
    </div>
  );
};

export default BaseDimoButton;

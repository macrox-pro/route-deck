package service

import (
	"github.com/macrox-pro/route-deck/internal/domain"
)

// CapabilityHintID is a closed wire token. Frontend owns user-facing copy (i18n).
type CapabilityHintID string

// Closed capability hint IDs (RD-081).
const (
	HintProxyUnreachable CapabilityHintID = "proxy_unreachable"
	HintProxyAuthFailed  CapabilityHintID = "proxy_auth_failed"
	HintUDPLimited       CapabilityHintID = "udp_limited"
	HintHTTPUDP          CapabilityHintID = "http_udp"
	HintDirectUDP        CapabilityHintID = "direct_udp"
	HintDegradedGeneric  CapabilityHintID = "degraded_generic"
)

// Capability hint attr keys (machine only; no English).
const (
	HintAttrProxyID   = "proxy_id"
	HintAttrProfileID = "profile_id"
)

// CapabilityHint is one derived hint for the UI.
type CapabilityHint struct {
	ID    CapabilityHintID
	Attrs map[string]string
}

// ProxyHintFact is catalog + health for hint derivation.
type ProxyHintFact struct {
	ID     domain.ProxyID
	Kind   domain.ProxyKind
	Health domain.ProxyHealth
}

// DashboardHintInput selects profiles and protection for Dashboard page hints.
type DashboardHintInput struct {
	DesiredSet       bool
	Desired          domain.Profile
	DesiredOK        bool
	AppliedConfirmed bool
	Applied          domain.Profile
	AppliedOK        bool
	Protection       domain.ProtectionState
	Proxies          map[domain.ProxyID]ProxyHintFact
}

// HintsForDashboard merges Applied (if confirmed) and Desired (if set).
// When they share an ID, evaluates once. Emits degraded_generic when Protection is
// Degraded and no more-specific hint fired.
func HintsForDashboard(in DashboardHintInput) []CapabilityHint {
	var out []CapabilityHint
	evaluatedSame := in.DesiredOK && in.AppliedOK && in.DesiredSet && in.AppliedConfirmed &&
		in.Desired.ID != "" && in.Desired.ID == in.Applied.ID

	if in.AppliedConfirmed && in.AppliedOK {
		out = append(out, hintsForProfile(in.Applied, in.Proxies, true)...)
	}
	if in.DesiredSet && in.DesiredOK && !evaluatedSame {
		out = append(out, hintsForProfile(in.Desired, in.Proxies, true)...)
	}
	out = dedupeHints(out)
	if in.Protection == domain.ProtectionStateDegraded && !hasSpecificHint(out) {
		out = append(out, CapabilityHint{ID: HintDegradedGeneric})
	}
	return out
}

// HintsForProfileRow returns hints for one catalog profile vs current proxy health.
// degraded_generic only when this profile is Desired, Protection is Degraded, and no specific hints.
func HintsForProfileRow(
	profile domain.Profile,
	proxies map[domain.ProxyID]ProxyHintFact,
	desiredID domain.ProfileID,
	desiredSet bool,
	protection domain.ProtectionState,
) []CapabilityHint {
	out := hintsForProfile(profile, proxies, true)
	out = dedupeHints(out)
	if desiredSet && desiredID == profile.ID &&
		protection == domain.ProtectionStateDegraded &&
		!hasSpecificHint(out) {
		out = append(out, CapabilityHint{
			ID:    HintDegradedGeneric,
			Attrs: map[string]string{HintAttrProfileID: string(profile.ID)},
		})
	}
	return out
}

func hintsForProfile(profile domain.Profile, proxies map[domain.ProxyID]ProxyHintFact, withProfileID bool) []CapabilityHint {
	profileID := ""
	if withProfileID {
		profileID = string(profile.ID)
	}
	var out []CapabilityHint
	for _, policy := range profile.Policies {
		proxyID, ok := policy.Action.ProxyID()
		if !ok {
			continue
		}
		fact, ok := proxies[proxyID]
		if !ok {
			continue
		}
		out = append(out, hintsFromPolicies([]domain.ApplicationPolicy{policy}, fact, profileID)...)
	}
	return out
}

func hintsFromPolicies(policies []domain.ApplicationPolicy, fact ProxyHintFact, profileID string) []CapabilityHint {
	var out []CapabilityHint
	for _, policy := range policies {
		proxyID, ok := policy.Action.ProxyID()
		if !ok || proxyID != fact.ID {
			continue
		}
		attrs := map[string]string{HintAttrProxyID: string(fact.ID)}
		if profileID != "" {
			attrs[HintAttrProfileID] = profileID
		}
		switch fact.Health {
		case domain.ProxyHealthUnavailable:
			out = append(out, CapabilityHint{ID: HintProxyUnreachable, Attrs: cloneAttrs(attrs)})
		case domain.ProxyHealthAuthenticationFailed:
			out = append(out, CapabilityHint{ID: HintProxyAuthFailed, Attrs: cloneAttrs(attrs)})
		case domain.ProxyHealthUnknown,
			domain.ProxyHealthChecking,
			domain.ProxyHealthAvailable,
			domain.ProxyHealthTCPAvailableUDPUnavailable:
			// No reachability/auth hint for these health tokens.
		}
		if policy.UDPLimitation == domain.UDPLimitationDirectUDP {
			out = append(out, CapabilityHint{ID: HintDirectUDP, Attrs: cloneAttrs(attrs)})
			continue
		}
		if !scopeNeedsUDP(policy.ProtocolScope) {
			continue
		}
		switch fact.Kind {
		case domain.ProxyKindSOCKS5:
			if fact.Health == domain.ProxyHealthTCPAvailableUDPUnavailable {
				out = append(out, CapabilityHint{ID: HintUDPLimited, Attrs: cloneAttrs(attrs)})
			}
		case domain.ProxyKindHTTP:
			out = append(out, CapabilityHint{ID: HintHTTPUDP, Attrs: cloneAttrs(attrs)})
		}
	}
	return out
}

func scopeNeedsUDP(scope domain.ProtocolScope) bool {
	switch scope {
	case domain.ProtocolScopeUDP, domain.ProtocolScopeBOTH:
		return true
	case domain.ProtocolScopeTCP:
		return false
	default:
		return false
	}
}

func hasSpecificHint(hints []CapabilityHint) bool {
	for _, h := range hints {
		switch h.ID {
		case HintProxyUnreachable, HintProxyAuthFailed, HintUDPLimited, HintHTTPUDP, HintDirectUDP:
			return true
		case HintDegradedGeneric:
			// Aggregate-only; does not count as a specific gap hint.
		}
	}
	return false
}

func dedupeHints(hints []CapabilityHint) []CapabilityHint {
	if len(hints) == 0 {
		return nil
	}
	seen := make(map[string]struct{}, len(hints))
	out := make([]CapabilityHint, 0, len(hints))
	for _, h := range hints {
		key := string(h.ID) + "\x00" + h.Attrs[HintAttrProxyID] + "\x00" + h.Attrs[HintAttrProfileID]
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, h)
	}
	return out
}

func cloneAttrs(in map[string]string) map[string]string {
	if len(in) == 0 {
		return nil
	}
	out := make(map[string]string, len(in))
	for k, v := range in {
		out[k] = v
	}
	return out
}

// ProxyFactsFromRows builds a lookup map from snapshot proxy rows.
func ProxyFactsFromRows(rows []ProxyHealthRow) map[domain.ProxyID]ProxyHintFact {
	out := make(map[domain.ProxyID]ProxyHintFact, len(rows))
	for _, row := range rows {
		out[row.ID] = ProxyHintFact{ID: row.ID, Kind: row.Kind, Health: row.Health}
	}
	return out
}

package service_test

import (
	"testing"

	"github.com/macrox-pro/route-deck/internal/application/service"
	"github.com/macrox-pro/route-deck/internal/domain"
)

func mustProxyAction(t *testing.T, id domain.ProxyID) domain.RoutingAction {
	t.Helper()
	a, err := domain.ProxyAction(id)
	if err != nil {
		t.Fatalf("ProxyAction: %v", err)
	}
	return a
}

func mustPolicy(t *testing.T, process string, action domain.RoutingAction, scope domain.ProtocolScope, lim domain.UDPLimitation) domain.ApplicationPolicy {
	t.Helper()
	p, err := domain.NewApplicationPolicy(domain.ProcessIdentityID(process), action, scope, lim)
	if err != nil {
		t.Fatalf("NewApplicationPolicy: %v", err)
	}
	return p
}

func mustProfile(t *testing.T, id, name string, policies []domain.ApplicationPolicy) domain.Profile {
	t.Helper()
	p, err := domain.NewProfile(domain.ProfileID(id), name, policies)
	if err != nil {
		t.Fatalf("NewProfile: %v", err)
	}
	return p
}

func hintIDs(hints []service.CapabilityHint) []service.CapabilityHintID {
	out := make([]service.CapabilityHintID, 0, len(hints))
	for _, h := range hints {
		out = append(out, h.ID)
	}
	return out
}

func containsID(hints []service.CapabilityHint, id service.CapabilityHintID) bool {
	for _, h := range hints {
		if h.ID == id {
			return true
		}
	}
	return false
}

func TestCapabilityHintsIDs(t *testing.T) {
	socks := service.ProxyHintFact{
		ID: "p1", Kind: domain.ProxyKindSOCKS5, Health: domain.ProxyHealthTCPAvailableUDPUnavailable,
	}
	httpProxy := service.ProxyHintFact{
		ID: "p2", Kind: domain.ProxyKindHTTP, Health: domain.ProxyHealthAvailable,
	}
	down := service.ProxyHintFact{
		ID: "p3", Kind: domain.ProxyKindSOCKS5, Health: domain.ProxyHealthUnavailable,
	}
	authFail := service.ProxyHintFact{
		ID: "p4", Kind: domain.ProxyKindSOCKS5, Health: domain.ProxyHealthAuthenticationFailed,
	}
	proxies := map[domain.ProxyID]service.ProxyHintFact{
		"p1": socks, "p2": httpProxy, "p3": down, "p4": authFail,
	}

	t.Run("udp_limited", func(t *testing.T) {
		profile := mustProfile(t, "prof", "P", []domain.ApplicationPolicy{
			mustPolicy(t, "a", mustProxyAction(t, "p1"), domain.ProtocolScopeBOTH, domain.UDPLimitationAbsent),
		})
		hints := service.HintsForProfileRow(profile, proxies, "", false, domain.ProtectionStateActive)
		if !containsID(hints, service.HintUDPLimited) {
			t.Fatalf("want udp_limited, got %v", hintIDs(hints))
		}
	})

	t.Run("http_udp", func(t *testing.T) {
		profile := mustProfile(t, "prof", "P", []domain.ApplicationPolicy{
			mustPolicy(t, "a", mustProxyAction(t, "p2"), domain.ProtocolScopeBOTH, domain.UDPLimitationAbsent),
		})
		hints := service.HintsForProfileRow(profile, proxies, "", false, domain.ProtectionStateActive)
		if !containsID(hints, service.HintHTTPUDP) {
			t.Fatalf("want http_udp, got %v", hintIDs(hints))
		}
		if containsID(hints, service.HintUDPLimited) {
			t.Fatalf("http must not emit udp_limited: %v", hintIDs(hints))
		}
	})

	t.Run("direct_udp_skips_http_udp", func(t *testing.T) {
		profile := mustProfile(t, "prof", "P", []domain.ApplicationPolicy{
			mustPolicy(t, "a", mustProxyAction(t, "p2"), domain.ProtocolScopeBOTH, domain.UDPLimitationDirectUDP),
		})
		hints := service.HintsForProfileRow(profile, proxies, "", false, domain.ProtectionStateActive)
		if !containsID(hints, service.HintDirectUDP) {
			t.Fatalf("want direct_udp, got %v", hintIDs(hints))
		}
		if containsID(hints, service.HintHTTPUDP) {
			t.Fatalf("direct_udp must not also emit http_udp: %v", hintIDs(hints))
		}
	})

	t.Run("proxy_unreachable", func(t *testing.T) {
		profile := mustProfile(t, "prof", "P", []domain.ApplicationPolicy{
			mustPolicy(t, "a", mustProxyAction(t, "p3"), domain.ProtocolScopeTCP, domain.UDPLimitationAbsent),
		})
		hints := service.HintsForProfileRow(profile, proxies, "", false, domain.ProtectionStateActive)
		if !containsID(hints, service.HintProxyUnreachable) {
			t.Fatalf("want proxy_unreachable, got %v", hintIDs(hints))
		}
	})

	t.Run("proxy_auth_failed", func(t *testing.T) {
		profile := mustProfile(t, "prof", "P", []domain.ApplicationPolicy{
			mustPolicy(t, "a", mustProxyAction(t, "p4"), domain.ProtocolScopeTCP, domain.UDPLimitationAbsent),
		})
		hints := service.HintsForProfileRow(profile, proxies, "", false, domain.ProtectionStateActive)
		if !containsID(hints, service.HintProxyAuthFailed) {
			t.Fatalf("want proxy_auth_failed, got %v", hintIDs(hints))
		}
	})

	t.Run("tcp_only_skips_udp_hints", func(t *testing.T) {
		profile := mustProfile(t, "prof", "P", []domain.ApplicationPolicy{
			mustPolicy(t, "a", mustProxyAction(t, "p1"), domain.ProtocolScopeTCP, domain.UDPLimitationAbsent),
		})
		hints := service.HintsForProfileRow(profile, proxies, "", false, domain.ProtectionStateActive)
		if containsID(hints, service.HintUDPLimited) || containsID(hints, service.HintHTTPUDP) {
			t.Fatalf("TCP-only must not emit udp hints: %v", hintIDs(hints))
		}
	})

	t.Run("direct_and_block_excluded", func(t *testing.T) {
		profile := mustProfile(t, "prof", "P", []domain.ApplicationPolicy{
			mustPolicy(t, "a", domain.DirectAction(), domain.ProtocolScopeBOTH, domain.UDPLimitationAbsent),
			mustPolicy(t, "b", domain.BlockAction(), domain.ProtocolScopeBOTH, domain.UDPLimitationAbsent),
		})
		hints := service.HintsForProfileRow(profile, proxies, "prof", true, domain.ProtectionStateDegraded)
		if containsID(hints, service.HintUDPLimited) || containsID(hints, service.HintHTTPUDP) ||
			containsID(hints, service.HintProxyUnreachable) {
			t.Fatalf("Direct/Block must not emit proxy/udp hints: %v", hintIDs(hints))
		}
		if !containsID(hints, service.HintDegradedGeneric) {
			t.Fatalf("desired+degraded with no specific want degraded_generic, got %v", hintIDs(hints))
		}
	})
}

func TestCapabilityHintsDashboardMerge(t *testing.T) {
	socks := service.ProxyHintFact{
		ID: "p1", Kind: domain.ProxyKindSOCKS5, Health: domain.ProxyHealthTCPAvailableUDPUnavailable,
	}
	down := service.ProxyHintFact{
		ID: "p2", Kind: domain.ProxyKindSOCKS5, Health: domain.ProxyHealthUnavailable,
	}
	proxies := map[domain.ProxyID]service.ProxyHintFact{"p1": socks, "p2": down}

	applied := mustProfile(t, "a", "Applied", []domain.ApplicationPolicy{
		mustPolicy(t, "x", mustProxyAction(t, "p1"), domain.ProtocolScopeBOTH, domain.UDPLimitationAbsent),
	})
	desired := mustProfile(t, "b", "Desired", []domain.ApplicationPolicy{
		mustPolicy(t, "y", mustProxyAction(t, "p2"), domain.ProtocolScopeTCP, domain.UDPLimitationAbsent),
	})

	hints := service.HintsForDashboard(service.DashboardHintInput{
		DesiredSet:       true,
		Desired:          desired,
		DesiredOK:        true,
		AppliedConfirmed: true,
		Applied:          applied,
		AppliedOK:        true,
		Protection:       domain.ProtectionStateDegraded,
		Proxies:          proxies,
	})
	if !containsID(hints, service.HintUDPLimited) {
		t.Fatalf("want udp_limited from applied, got %v", hintIDs(hints))
	}
	if !containsID(hints, service.HintProxyUnreachable) {
		t.Fatalf("want proxy_unreachable from desired, got %v", hintIDs(hints))
	}
	if containsID(hints, service.HintDegradedGeneric) {
		t.Fatalf("specific hints present; must not emit degraded_generic: %v", hintIDs(hints))
	}

	// Same ID once.
	same := service.HintsForDashboard(service.DashboardHintInput{
		DesiredSet:       true,
		Desired:          applied,
		DesiredOK:        true,
		AppliedConfirmed: true,
		Applied:          applied,
		AppliedOK:        true,
		Protection:       domain.ProtectionStateActive,
		Proxies:          proxies,
	})
	count := 0
	for _, h := range same {
		if h.ID == service.HintUDPLimited {
			count++
		}
	}
	if count != 1 {
		t.Fatalf("same desired=applied want 1 udp_limited, got %d in %v", count, hintIDs(same))
	}
}

func TestCapabilityHintsDashboardDegradedGeneric(t *testing.T) {
	// Degraded with Direct-only profile → no specific → degraded_generic.
	profile := mustProfile(t, "p", "P", []domain.ApplicationPolicy{
		mustPolicy(t, "a", domain.DirectAction(), "", domain.UDPLimitationAbsent),
	})
	hints := service.HintsForDashboard(service.DashboardHintInput{
		DesiredSet:       true,
		Desired:          profile,
		DesiredOK:        true,
		AppliedConfirmed: true,
		Applied:          profile,
		AppliedOK:        true,
		Protection:       domain.ProtectionStateDegraded,
		Proxies:          map[domain.ProxyID]service.ProxyHintFact{},
	})
	if !containsID(hints, service.HintDegradedGeneric) {
		t.Fatalf("want degraded_generic, got %v", hintIDs(hints))
	}
}

func TestCapabilityHintsTCPOnlyUDPLimitedActive(t *testing.T) {
	// RD-082: TCP-only + UDP-limited health + Active → no udp_limited, no degraded_generic.
	socks := service.ProxyHintFact{
		ID: "p1", Kind: domain.ProxyKindSOCKS5, Health: domain.ProxyHealthTCPAvailableUDPUnavailable,
	}
	proxies := map[domain.ProxyID]service.ProxyHintFact{"p1": socks}
	profile := mustProfile(t, "prof", "P", []domain.ApplicationPolicy{
		mustPolicy(t, "a", mustProxyAction(t, "p1"), domain.ProtocolScopeTCP, domain.UDPLimitationAbsent),
	})

	row := service.HintsForProfileRow(profile, proxies, "prof", true, domain.ProtectionStateActive)
	if containsID(row, service.HintUDPLimited) || containsID(row, service.HintDegradedGeneric) {
		t.Fatalf("TCP-only Active must not emit udp_limited/degraded_generic: %v", hintIDs(row))
	}

	dash := service.HintsForDashboard(service.DashboardHintInput{
		DesiredSet:       true,
		Desired:          profile,
		DesiredOK:        true,
		AppliedConfirmed: true,
		Applied:          profile,
		AppliedOK:        true,
		Protection:       domain.ProtectionStateActive,
		Proxies:          proxies,
	})
	if containsID(dash, service.HintUDPLimited) || containsID(dash, service.HintDegradedGeneric) {
		t.Fatalf("dashboard TCP-only Active must not emit udp_limited/degraded_generic: %v", hintIDs(dash))
	}

	// BOTH + Degraded still gets udp_limited.
	both := mustProfile(t, "both", "Both", []domain.ApplicationPolicy{
		mustPolicy(t, "a", mustProxyAction(t, "p1"), domain.ProtocolScopeBOTH, domain.UDPLimitationAbsent),
	})
	bothHints := service.HintsForProfileRow(both, proxies, "both", true, domain.ProtectionStateDegraded)
	if !containsID(bothHints, service.HintUDPLimited) {
		t.Fatalf("BOTH+Degraded want udp_limited, got %v", hintIDs(bothHints))
	}
}

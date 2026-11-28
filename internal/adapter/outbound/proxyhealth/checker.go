// Package proxyhealth probes TCP, HTTP CONNECT, and SOCKS5 proxy health.
package proxyhealth

import (
	"bufio"
	"context"
	"encoding/base64"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
	"time"

	"github.com/macrox-pro/route-deck/internal/application/port"
	"github.com/macrox-pro/route-deck/internal/domain"
)

// probeConnectTarget is the CONNECT authority for HTTP and SOCKS5 health (ADR-0012 / ADR-0021).
const probeConnectTarget = "example.com:443"

const probeConnectHost = "example.com"
const probeConnectPort = 443

// Checker implements port.ProxyHealthChecker.
type Checker struct {
	DialTimeout time.Duration
}

var _ port.ProxyHealthChecker = (*Checker)(nil)

func (c *Checker) timeout() time.Duration {
	if c != nil && c.DialTimeout > 0 {
		return c.DialTimeout
	}
	return 3 * time.Second
}

// Check probes the endpoint. Password may be nil/empty for no-auth probes.
func (c *Checker) Check(ctx context.Context, endpoint domain.ProxyEndpoint, password []byte) (domain.ProxyHealth, error) {
	if err := ctx.Err(); err != nil {
		return "", fmt.Errorf("proxy health: %w", err)
	}
	addr := net.JoinHostPort(endpoint.Host, fmt.Sprintf("%d", endpoint.Port))
	timeout := c.timeout()
	dialer := net.Dialer{Timeout: timeout}

	switch endpoint.Kind {
	case domain.ProxyKindHTTP:
		conn, err := dialer.DialContext(ctx, "tcp", addr)
		if err != nil {
			return domain.ProxyHealthUnavailable, nil
		}
		defer func() { _ = conn.Close() }()
		return checkHTTP(conn, endpoint.Username, password, timeout)
	case domain.ProxyKindSOCKS5:
		return c.checkSOCKS5(ctx, dialer, addr, endpoint.Username, password)
	default:
		return domain.ProxyHealthUnknown, fmt.Errorf("proxy health: unknown kind %q", endpoint.Kind)
	}
}

func checkHTTP(conn net.Conn, username string, password []byte, timeout time.Duration) (domain.ProxyHealth, error) {
	_ = conn.SetDeadline(time.Now().Add(timeout))

	var req strings.Builder
	req.WriteString("CONNECT ")
	req.WriteString(probeConnectTarget)
	req.WriteString(" HTTP/1.1\r\nHost: ")
	req.WriteString(probeConnectTarget)
	req.WriteString("\r\n")
	if username != "" || len(password) > 0 {
		cred := username + ":" + string(password)
		req.WriteString("Proxy-Authorization: Basic ")
		req.WriteString(base64.StdEncoding.EncodeToString([]byte(cred)))
		req.WriteString("\r\n")
	}
	req.WriteString("\r\n")

	if _, err := conn.Write([]byte(req.String())); err != nil {
		return domain.ProxyHealthUnavailable, nil
	}

	reader := bufio.NewReader(conn)
	line, err := reader.ReadString('\n')
	if err != nil {
		return domain.ProxyHealthUnavailable, nil
	}
	status, ok := parseHTTPStatusLine(line)
	if !ok {
		return domain.ProxyHealthUnavailable, nil
	}
	switch status {
	case 200:
		return domain.ProxyHealthAvailable, nil
	case 407:
		return domain.ProxyHealthAuthenticationFailed, nil
	default:
		return domain.ProxyHealthUnavailable, nil
	}
}

func parseHTTPStatusLine(line string) (int, bool) {
	line = strings.TrimSpace(line)
	parts := strings.SplitN(line, " ", 3)
	if len(parts) < 2 {
		return 0, false
	}
	if !strings.HasPrefix(parts[0], "HTTP/") {
		return 0, false
	}
	code, err := strconv.Atoi(parts[1])
	if err != nil {
		return 0, false
	}
	return code, true
}

// SOCKS5 health follows RFC 1928. CONNECT and UDP ASSOCIATE cannot share one TCP
// session after a successful CONNECT, so this check uses two dials.
func (c *Checker) checkSOCKS5(ctx context.Context, dialer net.Dialer, addr, username string, password []byte) (domain.ProxyHealth, error) {
	if err := ctx.Err(); err != nil {
		return "", fmt.Errorf("proxy health: %w", err)
	}
	timeout := c.timeout()

	conn1, err := dialer.DialContext(ctx, "tcp", addr)
	if err != nil {
		return domain.ProxyHealthUnavailable, nil
	}
	_ = conn1.SetDeadline(time.Now().Add(timeout))
	if health, ok := socks5Handshake(conn1, username, password); !ok {
		_ = conn1.Close()
		return health, nil
	}
	if health, ok := socks5TCPConnect(conn1); !ok {
		_ = conn1.Close()
		return health, nil
	}
	_ = conn1.Close()

	if err := ctx.Err(); err != nil {
		return "", fmt.Errorf("proxy health: %w", err)
	}

	conn2, err := dialer.DialContext(ctx, "tcp", addr)
	if err != nil {
		return domain.ProxyHealthUnavailable, nil
	}
	defer func() { _ = conn2.Close() }()
	_ = conn2.SetDeadline(time.Now().Add(timeout))
	if health, ok := socks5Handshake(conn2, username, password); !ok {
		return health, nil
	}

	// UDP ASSOCIATE request per RFC 1928 CMD=0x03.
	udpReq := []byte{0x05, 0x03, 0x00, 0x01, 0, 0, 0, 0, 0, 0}
	if _, err := conn2.Write(udpReq); err != nil {
		return domain.ProxyHealthTCPAvailableUDPUnavailable, nil
	}
	udpResp := make([]byte, 10)
	n, err := conn2.Read(udpResp)
	if err != nil || n < 2 || udpResp[1] != 0x00 {
		return domain.ProxyHealthTCPAvailableUDPUnavailable, nil
	}
	return domain.ProxyHealthAvailable, nil
}

// socks5Handshake performs RFC 1928 §3 method negotiation (and RFC 1929 user/pass when selected).
// ok true means proceed; ok false means return health with a nil error.
func socks5Handshake(conn net.Conn, username string, password []byte) (domain.ProxyHealth, bool) {
	methods := []byte{0x00}
	if username != "" {
		methods = []byte{0x02, 0x00}
	}
	greeting := append([]byte{0x05, byte(len(methods))}, methods...)
	if _, err := conn.Write(greeting); err != nil {
		return domain.ProxyHealthUnavailable, false
	}
	resp := make([]byte, 2)
	if _, err := conn.Read(resp); err != nil {
		return domain.ProxyHealthUnavailable, false
	}
	if resp[0] != 0x05 {
		return domain.ProxyHealthUnavailable, false
	}
	switch resp[1] {
	case 0x00:
		return "", true
	case 0x02:
		if err := socks5UserPass(conn, username, password); err != nil {
			return domain.ProxyHealthAuthenticationFailed, false
		}
		return "", true
	case 0xFF:
		return domain.ProxyHealthAuthenticationFailed, false
	default:
		return domain.ProxyHealthUnavailable, false
	}
}

// socks5TCPConnect sends RFC 1928 CONNECT (CMD=0x01) to probeConnectTarget as ATYP
// DOMAINNAME, reads the reply, and returns without sending payload.
// ok true means CONNECT succeeded; ok false means return health with a nil error.
func socks5TCPConnect(conn net.Conn) (domain.ProxyHealth, bool) {
	host := []byte(probeConnectHost)
	req := make([]byte, 0, 4+1+len(host)+2)
	req = append(req, 0x05, 0x01, 0x00, 0x03, byte(len(host)))
	req = append(req, host...)
	req = append(req, byte(probeConnectPort>>8), byte(probeConnectPort&0xff))
	if _, err := conn.Write(req); err != nil {
		return domain.ProxyHealthUnavailable, false
	}
	if !socks5ReadReplyOK(conn) {
		return domain.ProxyHealthUnavailable, false
	}
	return "", true
}

// socks5ReadReplyOK reads an RFC 1928 reply (VER/REP/RSV/ATYP/BND.ADDR/BND.PORT).
// Returns true only when VER is 5 and REP is 0x00.
func socks5ReadReplyOK(conn net.Conn) bool {
	head := make([]byte, 4)
	if _, err := io.ReadFull(conn, head); err != nil {
		return false
	}
	if head[0] != 0x05 {
		return false
	}
	rep := head[1]
	switch head[3] {
	case 0x01:
		buf := make([]byte, 6)
		if _, err := io.ReadFull(conn, buf); err != nil {
			return false
		}
	case 0x03:
		lenBuf := make([]byte, 1)
		if _, err := io.ReadFull(conn, lenBuf); err != nil {
			return false
		}
		n := int(lenBuf[0])
		rest := make([]byte, n+2)
		if _, err := io.ReadFull(conn, rest); err != nil {
			return false
		}
	case 0x04:
		buf := make([]byte, 18)
		if _, err := io.ReadFull(conn, buf); err != nil {
			return false
		}
	default:
		return false
	}
	return rep == 0x00
}

// socks5UserPass performs RFC 1929 username/password authentication.
func socks5UserPass(conn net.Conn, username string, password []byte) error {
	u := []byte(username)
	p := password
	if len(u) > 255 || len(p) > 255 {
		return fmt.Errorf("credentials too long")
	}
	msg := make([]byte, 0, 3+len(u)+len(p))
	msg = append(msg, 0x01, byte(len(u)))
	msg = append(msg, u...)
	msg = append(msg, byte(len(p)))
	msg = append(msg, p...)
	if _, err := conn.Write(msg); err != nil {
		return err
	}
	resp := make([]byte, 2)
	if _, err := conn.Read(resp); err != nil {
		return err
	}
	if resp[1] != 0x00 {
		return fmt.Errorf("auth rejected")
	}
	return nil
}

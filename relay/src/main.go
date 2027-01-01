// Пересылка для «ДнД с ИИ-мастером» на своём компьютере: сервер TURN плюс туннель ForTunnels.
// Сервер слушает только сам компьютер. Снаружи к нему можно попасть лишь через туннель и со случайным паролем.
package main

import (
	"bufio"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/pion/logging"
	"github.com/pion/turn/v5"
)

const (
	realm    = "dnd"
	settings = "https://fortunnels.ru/dashboard/settings"
)

var (
	site    = env("DND_SITE", "https://polsky242.github.io/")
	traffic atomic.Int64
	stdin   = bufio.NewReader(os.Stdin)
	errAuth = errors.New("туннель не открылся")
)

func env(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
func say(f string, a ...any) { fmt.Printf(f+"\n", a...) }
func ask(f string, a ...any) string {
	fmt.Printf(f, a...)
	s, err := stdin.ReadString('\n')
	if err != nil && s == "" {
		os.Exit(1)
	}
	return strings.TrimSpace(s)
}
func secret(n int) string { b := make([]byte, n); _, _ = rand.Read(b); return hex.EncodeToString(b) }

// ——— считаем, сколько прошло через туннель ———
type counted struct{ net.Conn }

func (c counted) Read(p []byte) (int, error) {
	n, e := c.Conn.Read(p)
	traffic.Add(int64(n))
	return n, e
}
func (c counted) Write(p []byte) (int, error) {
	n, e := c.Conn.Write(p)
	traffic.Add(int64(n))
	return n, e
}

type listener struct{ net.Listener }

func (l listener) Accept() (net.Conn, error) {
	c, err := l.Listener.Accept()
	if err != nil {
		return nil, err
	}
	return counted{c}, nil
}

// ——— сервер пересылки ———
// Адреса этого компьютера. Сначала домашняя сеть, потом остальное, потом адаптеры VPN и виртуальных машин.
func ownIPs() []net.IP {
	virtual := regexp.MustCompile(`(?i)tun|tap|wg|wireguard|vpn|vethernet|docker|virtual|vmware|hamachi|zerotier|tailscale|amnezia|outline`)
	var rank [3][]net.IP
	list, _ := net.Interfaces()
	for _, i := range list {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := i.Addrs()
		for _, a := range addrs {
			n, ok := a.(*net.IPNet)
			if !ok || n.IP.To4() == nil || n.IP.IsLinkLocalUnicast() {
				continue
			}
			k := 1
			if virtual.MatchString(i.Name) {
				k = 2
			} else if n.IP.IsPrivate() && n.IP.To4()[0] == 192 {
				k = 0
			}
			rank[k] = append(rank[k], n.IP.To4())
		}
	}
	return append(append(rank[0], rank[1]...), rank[2]...)
}

func startRelay(user, pass string) (*turn.Server, int, error) {
	ips := ownIPs()
	if len(ips) == 0 {
		return nil, 0, errors.New("не нашёл сетевого подключения")
	}
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return nil, 0, err
	}
	key := turn.GenerateAuthKey(user, realm, pass)
	log := logging.NewDefaultLoggerFactory()
	log.DefaultLogLevel = logging.LogLevelDisabled
	s, err := turn.NewServer(turn.ServerConfig{
		Realm: realm, LoggerFactory: log,
		AuthHandler: func(r *turn.RequestAttributes) (string, []byte, bool) { return r.Username, key, r.Username == user },
		ListenerConfigs: []turn.ListenerConfig{{
			Listener:              listener{l},
			RelayAddressGenerator: &turn.RelayAddressGeneratorStatic{RelayAddress: ips[0], Address: ips[0].String()},
			// Пересылаем только браузеру на этом компьютере и между игроками. До домашней сети и чужих адресов через нас не добраться.
			PermissionHandler: func(_ net.Addr, peer net.IP) bool {
				for _, ip := range ownIPs() {
					if ip.Equal(peer) {
						return true
					}
				}
				return false
			},
		}},
	})
	if err != nil {
		_ = l.Close()
		return nil, 0, err
	}
	return s, l.Addr().(*net.TCPAddr).Port, nil
}

// Проверяем весь путь: через интернет, туннель и обратно в нашу пересылку.
func check(addr, user, pass string) error {
	c, err := net.DialTimeout("tcp", addr, 10*time.Second)
	if err != nil {
		return err
	}
	defer c.Close()
	log := logging.NewDefaultLoggerFactory()
	log.DefaultLogLevel = logging.LogLevelDisabled
	cl, err := turn.NewClient(&turn.ClientConfig{STUNServerAddr: addr, TURNServerAddr: addr, Conn: turn.NewSTUNConn(c), Username: user, Password: pass, Realm: realm, LoggerFactory: log})
	if err != nil {
		return err
	}
	defer cl.Close()
	if err = cl.Listen(); err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() {
		r, err := cl.Allocate()
		if err == nil {
			_ = r.Close()
		}
		done <- err
	}()
	select {
	case err = <-done:
		return err
	case <-time.After(15 * time.Second):
		return errors.New("нет ответа")
	}
}

// ——— ForTunnels ———
func find() string {
	if p := os.Getenv("FORTUNNELS"); p != "" {
		return p
	}
	if p, err := exec.LookPath("fortunnels"); err == nil {
		return p
	}
	me, _ := os.Executable()
	base := filepath.Join(os.Getenv("LOCALAPPDATA"), "Microsoft", "WinGet")
	places := []string{filepath.Join(filepath.Dir(me), "fortunnels.exe"), filepath.Join(base, "Links", "fortunnels.exe")}
	deep, _ := filepath.Glob(filepath.Join(base, "Packages", "ForTunnels*", "fortunnels.exe"))
	for _, p := range append(places, deep...) {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	return ""
}
func attached(name string, args ...string) error {
	c := exec.Command(name, args...)
	c.Stdin, c.Stdout, c.Stderr = os.Stdin, os.Stdout, os.Stderr
	return c.Run()
}
func install() string {
	say("Программы ForTunnels на этом компьютере нет.")
	if runtime.GOOS == "windows" {
		ask("Нажми Enter, и я поставлю её из официального каталога Windows (winget). Закрой окно, если не хочешь. ")
		_ = attached("winget", "install", "-e", "--id", "ForTunnels.ForTunnels")
		if p := find(); p != "" {
			return p
		}
	}
	say("Поставить не вышло. Скачай её сам: https://fortunnels.ru/#downloads\nРаспакуй, назови файл fortunnels.exe и положи рядом с этой программой. Потом запусти меня снова.")
	return ""
}
func login(ft string) {
	say("\nНужен CLI-токен ForTunnels. Открываю страницу настроек: %s", settings)
	say("Зарегистрируйся, создай там CLI-токен, скопируй его и вставь сюда.")
	say("Его примет сама программа ForTunnels, буквы на экране не появятся. После вставки нажми Enter.\n")
	open(settings)
	_ = attached(ft, "config", "add-authtoken", "--stdin")
}
func open(url string) {
	if os.Getenv("DND_NO_BROWSER") != "" {
		return
	}
	switch runtime.GOOS {
	case "windows":
		_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		_ = exec.Command("open", url).Start()
	default:
		_ = exec.Command("xdg-open", url).Start()
	}
}

var public = regexp.MustCompile(`tcp://([\w.\-]+:\d+)`)

// tunnel держит туннель, пока он жив. ready вызывается, когда ForTunnels выдал адрес.
func tunnel(ft string, port int, ready func(addr string)) error {
	c := exec.Command(ft, "tcp", fmt.Sprint(port))
	r, w := io.Pipe()
	c.Stdout, c.Stderr = w, w
	if err := c.Start(); err != nil {
		return err
	}
	child.Store(c.Process)
	go func() { _ = c.Wait(); _ = w.Close() }()
	var tail []string
	got := false
	sc := bufio.NewScanner(r)
	for sc.Scan() {
		line := sc.Text()
		if m := public.FindStringSubmatch(line); m != nil && !got && strings.Contains(line, "Public") {
			got = true
			go ready(m[1])
		}
		if tail = append(tail, line); len(tail) > 12 {
			tail = tail[1:]
		}
	}
	child.Store((*os.Process)(nil))
	if !got {
		say("\nForTunnels ответил:\n  %s\n", strings.Join(tail, "\n  "))
		return errAuth
	}
	return nil
}

var child atomic.Pointer[os.Process]

func pack(addr, user, pass string) string {
	b, _ := json.Marshal([]any{[]string{"turn:" + addr + "?transport=tcp"}, user, pass})
	return base64.RawURLEncoding.EncodeToString(b)
}

func main() {
	console()
	say("Связь для «ДнД с ИИ-мастером»\n")
	ft := find()
	if ft == "" {
		if ft = install(); ft == "" {
			ask("Нажми Enter, чтобы закрыть. ")
			return
		}
	}
	if exec.Command(ft, "config", "check").Run() != nil {
		login(ft)
	}
	user, pass := "dnd", secret(12)
	srv, port, err := startRelay(user, pass)
	if err != nil {
		say("Пересылка не запустилась: %v", err)
		ask("Нажми Enter, чтобы закрыть. ")
		return
	}
	var stop atomic.Bool
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
	go func() {
		<-sig
		stop.Store(true)
		say("\nЗакрываю туннель…")
		// Ctrl+C приходит и программе туннеля: даём ей время убрать за собой.
		time.Sleep(4 * time.Second)
		if p := child.Load(); p != nil {
			_ = p.Kill()
		}
		_ = srv.Close()
		os.Exit(0)
	}()
	go func() {
		for last := int64(0); ; time.Sleep(time.Minute) {
			if n := traffic.Load(); n-last > 1<<20 {
				say("%s  через туннель прошло %d МБ", time.Now().Format("15:04"), n>>20)
				last = n
			}
		}
	}()
	for try := 0; !stop.Load(); {
		say("Открываю туннель…")
		began := time.Now()
		err := tunnel(ft, port, func(addr string) {
			var bad error
			for i := 0; i < 4; i++ {
				if bad = check(addr, user, pass); bad == nil {
					break
				}
				time.Sleep(2 * time.Second)
			}
			if bad != nil {
				say("Туннель открылся, но проверка не прошла: %v\nВсё равно открываю сайт, он проверит ещё раз.", bad)
			} else {
				say("Туннель работает, проверка прошла.")
			}
			link := site + "#relay=" + pack(addr, user, pass)
			open(link)
			say("\nОткрыл сайт игры, настройки он возьмёт сам. Если открылся не тот браузер, вставь в нужный этот адрес:\n%s\n", link)
			say("Друзьям его не отправляй: им нужна ссылка из комнаты.\nНе закрывай это окно до конца игры. Закончить: Ctrl+C.\n")
		})
		if stop.Load() {
			break
		}
		if errors.Is(err, errAuth) {
			if try++; strings.ToLower(ask("Enter — попробовать ещё раз. Буква т и Enter — ввести токен заново. ")) == "т" {
				login(ft)
			}
			continue
		}
		if err != nil {
			say("ForTunnels не запустился: %v", err)
		} else {
			say("\nТуннель закрылся. На бесплатном тарифе он живёт 8 часов. Открою новый и обновлю настройки на сайте.")
		}
		if time.Since(began) < 30*time.Second {
			time.Sleep(15 * time.Second)
		}
	}
	select {}
}

---
title: eSSL K30 not connecting to your ADMS server: the checks that found it
description: eSSL K30 shows a server, but your server receives nothing? Check the IP, DNS, port, HTTPS and .aspx paths in this order, and read the real traffic.
date: 2026-12-25
series: backend
for: somesh
tags: essl k30, adms, biometric attendance, iclock, integration
rank: 1
draft: false
---

If an eSSL K30 shows a server address and your server receives nothing, first check that the machine has a real IP address, then replace the domain name with the server's IP address. On the machine I connected, the Wi-Fi settings had no DNS field, so with a domain name it never sent a single packet. The rest of this page is the order I would check things in next time.

This comes from connecting a K30 at a government school in Indore to my own Spring Boot server. The firmware on yours may differ, so treat each step as a test, not as a rule.

## Step 1: does the machine have an IP address?

Open the wireless settings on the machine. If the address reads `0.0.0.0`, the network gave it nothing, and no server setting will help.

- The K30 I used joined only 2.4 GHz Wi-Fi. If the router has one name for both bands, or 2.4 GHz is switched off, it stays outside.
- DHCP did not give it an address. Setting a fixed IP, gateway and subnet mask by hand did.
- Pick an address the router does not hand out to other devices, and write it on a label.

## Step 2: use the IP address of the server, not the domain

Go to Menu, Comm, Cloud Server (called ADMS on some versions). Switch **Domain Name** off and type the server's IP address and port.

A device needs DNS to turn a name into an address. If its Wi-Fi page has nowhere to enter a DNS server, the name leads nowhere, and the screen does not tell you. With Domain Name on, the port field was also hidden, so the machine chose a port by itself.

The price for this: when your server's IP address changes, somebody has to walk to the machine. Give the server a fixed address before you install the first device.

## Step 3: read the traffic, not the screen

This is the step that saves the night. On the server, watch what arrives:

```bash
sudo tcpdump -n -i any "tcp and (port 80 or port 443 or port 8080 or port 8081)"
```

Then restart the machine and look:

| What you see | What it means |
|---|---|
| Nothing at all | The machine has no route to you, or a firewall drops it before the server |
| Connections on a port you did not expect | The machine uses its own port. Listen there too |
| Readable text such as `GET /iclock/cdata` | It speaks plain HTTP |
| Unreadable first packet of a few hundred bytes | It speaks TLS, so your port must answer with HTTPS |

On a cloud server, open the ports in the provider's firewall first. Packets that are dropped there never reach `tcpdump`, and an empty screen then means nothing.

## Step 4: do not trust the HTTPS switch

On my machine, the HTTPS setting changed when I answered the "Restart to take effect?" question, and the display did not always match what the machine really did. I stopped fighting it and made the server accept both: plain HTTP on one port, HTTPS on another, both leading to the same application.

If you use Caddy or Nginx in front, check that it does not redirect the plain HTTP port to HTTPS. A browser follows a redirect. An attendance machine may not.

## Step 5: expect .aspx at the end of the paths

The push protocol calls a few addresses on your server:

- `/iclock/cdata` for the first greeting and for the attendance records
- `/iclock/getrequest` to ask whether you have a command for it

This firmware added `.aspx`, so the requests were `/iclock/cdata.aspx` and `/iclock/getrequest.aspx`. A route for the short form answers 404, and the machine keeps trying in silence. Accept both, for example with a rewrite in the proxy:

```text
@aspx path_regexp dev ^/iclock/(\w+)\.aspx$
rewrite @aspx /iclock/{re.dev.1}
```

## Step 6: make the same record harmless when it comes twice

A machine that loses its connection sends its stored records again later. Use the device serial number, the person's number and the time of the scan as one unique key. Then a repeated record changes nothing, and nobody is marked present twice.

Payments need the same protection. The code for it is in [handling Razorpay webhooks that arrive twice](/blog/idempotent-razorpay-webhooks-spring-boot/).

## A checklist to keep beside the machine

1. 2.4 GHz Wi-Fi, a fixed IP address, a label with that address
2. Domain Name off, the server's IP address and port typed in
3. Ports open in the cloud firewall and on the server
4. Server answers on HTTP and on HTTPS
5. Paths work with and without `.aspx`
6. Restart with the power button. The reset entry sits next to the restart entry in the menu, and it cost me all settings once

## FAQ

### Why does the K30 show a server but send nothing?

The screen shows what somebody typed, not whether it works. The usual reasons are no IP address, a domain name the machine cannot look up, or a port that is closed on the way.

### Which port does an eSSL ADMS device use?

The one in its Cloud Server settings. With the domain name mode on, the machine I used hid that field and chose a port itself, so watch the traffic to see the real one.

### Can the attendance machine work with my own software?

Yes. The machine pushes its records by HTTP to an address you choose, so any server that answers the `/iclock/` paths can receive them. No Windows program has to run beside it.

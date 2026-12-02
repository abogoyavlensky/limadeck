use limadeck_core::instance::{self, Status};

const STOPPED: &str = include_str!("fixtures/list-stopped.ndjson");
const RUNNING: &str = include_str!("fixtures/list-running.ndjson");
const BROKEN: &str = include_str!("fixtures/list-broken.ndjson");
const BROKEN_STDERR: &str = "time=\"2026-12-02T09:17:57Z\" level=warning msg=\"instance `bad` has errors\" errors=\"[failed to unmarshal YAML (main file `/home/dev/.lima/bad/lima.yaml`): [1:9] sequence end token ']' not found\\n>  1 | images: [\\n               ^\\n]\"\n";
const HA_FAILED: &str = include_str!("fixtures/ha-stderr-failed.log");

#[test]
fn parses_a_stopped_instance() {
    let list = instance::parse_list(STOPPED, "").unwrap();
    assert_eq!(list.len(), 1);
    let i = &list[0];
    assert_eq!(i.name, "fx");
    assert_eq!(i.status, Status::Stopped);
    assert_eq!(i.vm_type, "qemu");
    assert_eq!(i.arch, "x86_64");
    assert_eq!(i.cpus, 1);
    assert_eq!(i.memory_label, "1 GiB");
    assert_eq!(i.disk_label, "3 GiB");
    assert_eq!(i.ssh, "", "no SSH address while stopped");
    assert_eq!(i.image, "alpine-3.24.4-x86_64-cloudinit-r0.qcow2");
    assert!(i.mounts.is_empty());
    assert_eq!(i.lima_version, "2.3.0");
    assert!(!i.protected);
    assert!(i.errors.is_empty());
}

#[test]
fn parses_a_running_instance_with_mounts_and_ports() {
    let list = instance::parse_list(RUNNING, "").unwrap();
    let i = &list[0];
    assert_eq!(i.status, Status::Running);
    assert!(i.ssh.starts_with("127.0.0.1:"), "{}", i.ssh);
    assert_eq!(i.mounts.len(), 2);
    assert_eq!(i.mounts[0].location, "/home/dev");
    assert!(!i.mounts[0].writable);
    assert_eq!(i.mounts[1].location, "/tmp/share");
    assert!(i.mounts[1].writable);
    assert_eq!(i.port_forwards.len(), 1);
    assert_eq!(i.port_forwards[0].guest, "guest :8080");
    assert_eq!(i.port_forwards[0].host, "127.0.0.1:18080");
}

#[test]
fn an_instance_that_does_not_load_is_broken_with_the_stderr_error() {
    let list = instance::parse_list(BROKEN, BROKEN_STDERR).unwrap();
    let i = &list[0];
    assert_eq!(i.name, "bad");
    assert_eq!(i.status, Status::Broken);
    assert_eq!(i.errors.len(), 1);
    assert!(i.errors[0].starts_with("failed to unmarshal YAML"), "{}", i.errors[0]);
    assert!(i.errors[0].contains("sequence end token"));
}

#[test]
fn broken_without_stderr_still_explains() {
    let list = instance::parse_list(BROKEN, "").unwrap();
    assert_eq!(list[0].status, Status::Broken);
    assert_eq!(list[0].errors, vec!["Lima could not load this instance."]);
}

#[test]
fn parses_arrays_and_sorts() {
    let a = STOPPED.trim().replace("\"name\":\"fx\"", "\"name\":\"zz\"");
    let b = RUNNING.trim().replace("\"name\":\"fx\"", "\"name\":\"aa\"");
    let list = instance::parse_list(&format!("[{a},{b}]"), "").unwrap();
    assert_eq!(list.iter().map(|i| i.name.as_str()).collect::<Vec<_>>(), ["aa", "zz"]);
    assert!(instance::parse_list("", "").unwrap().is_empty());
    assert!(instance::parse_list("{nope", "").is_err());
}

#[test]
fn reads_host_agent_logs() {
    let tail = instance::log_tail(HA_FAILED, 3);
    assert_eq!(tail.last().unwrap().0, "fatal");
    assert!(tail.last().unwrap().1.contains("could not find firmware"));
    assert!(tail.iter().all(|(level, _)| level != "debug"));
}

#[test]
fn logfmt_reads_quoted_values() {
    let f = instance::logfmt(r#"time="x" level=info msg="a \"b\" c\nd" bare"#);
    assert_eq!(f["level"], "info");
    assert_eq!(f["msg"], "a \"b\" c\nd");
    assert_eq!(f["bare"], "");
}

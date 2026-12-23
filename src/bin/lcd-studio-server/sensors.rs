//! Fallback readings in NZXT CAM's MonitoringData shape, for when CAM is not feeding us.

use crate::server::Hub;
use nvml_wrapper::{Nvml, enum_wrappers::device::{Clock, TemperatureSensor}};
use serde_json::{Value, json};
use std::{thread::sleep, time::Duration};
use sysinfo::{Components, System};

const MIB: u64 = 1024 * 1024;

pub fn run(hub: &Hub) {
    let Ok(mut sys) = System::new() else { return };
    let mut nvml = None;
    loop {
        sleep(Duration::from_secs(1));
        if !hub.watched() || hub.cam_is_feeding() {
            nvml = None; // lets the GPU driver go idle
            continue;
        }
        let gpus = nvml.get_or_insert_with(|| Nvml::init().ok()).as_ref().map(gpus).unwrap_or_default();
        hub.monitoring.send_replace(read(&mut sys, gpus).to_string());
    }
}

fn read(sys: &mut System, gpus: Vec<Value>) -> Value {
    sys.refresh_cpu_all();
    sys.refresh_memory();
    let cpu = sys.cpus().first();
    let parts = Components::new_with_refreshed_list().ok();
    let temperature = parts
        .iter()
        .flat_map(|p| p.iter())
        .find(|c| ["Package id 0", "Tctl", "Tdie"].iter().any(|l| c.label().contains(l)))
        .and_then(|c| c.temperature());
    json!({
        "cpus": [{
            "name": cpu.map(|c| c.brand()),
            "manufacturer": cpu.map(|c| c.vendor_id()),
            "load": sys.global_cpu_usage() / 100.0,
            "numCores": System::physical_core_count().ok(),
            "numThreads": sys.cpus().len(),
            "temperature": temperature,
            "frequency": sys.cpus().iter().map(|c| c.frequency()).max(),
        }],
        "gpus": gpus,
        "ram": { "totalSize": sys.total_memory() / MIB, "inUse": sys.used_memory() / MIB, "modules": [] },
        "kraken": {},
    })
}

// shortcut: NVIDIA only, AMD and Intel GPUs show readings once CAM feeds us.
fn gpus(nvml: &Nvml) -> Vec<Value> {
    (0..nvml.device_count().unwrap_or(0))
        .filter_map(|i| nvml.device_by_index(i).ok())
        .map(|d| {
            json!({
                "name": d.name().ok(),
                "load": d.utilization_rates().ok().map(|u| u.gpu as f64 / 100.0),
                "temperature": d.temperature(TemperatureSensor::Gpu).ok(),
                "frequency": d.clock_info(Clock::Graphics).ok(),
                "maxFrequency": d.max_clock_info(Clock::Graphics).ok(),
                "fanSpeed": d.fan_speed_rpm(0).ok(),
                "power": d.power_usage().ok().map(|mw| mw as f64 / 1000.0),
            })
        })
        .collect()
}

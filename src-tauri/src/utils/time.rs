use std::num::ParseIntError;

use time::{OffsetDateTime, macros::{format_description}};
use log::error;

pub(crate) fn create_timestamp() -> String {
    match OffsetDateTime::now_local() {
        Ok(dt) => {
            if let Ok(dt) = dt.format(&format_description!("[year]-[month]-[day] [hour]:[minute]:[second]")) {
                dt
            } else {
                time::OffsetDateTime::now_utc().to_string()
            }
        },
        Err(_) => {
            if let Ok(dt) = time::OffsetDateTime::now_utc().format(&format_description!("[year]-[month]-[day] [hour]:[minute]:[second]")) {
                dt
            } else {
                time::OffsetDateTime::now_utc().to_string()
            }
        }
    }
}

pub(crate) fn validate_year_month(year_month: &str, username: &str) -> Result<String, String> {
    let date_parts: Vec<&str> = year_month.split("-").collect();

    if date_parts.len() != 2 ||
        date_parts[0].len() != 4 ||
        !date_parts[0].chars().all(|c| c.is_ascii_digit()) ||
        date_parts[1].len() != 2 ||
        !date_parts[1].chars().all(|c| c.is_ascii_digit())
    {
        error!("User '{}' provided an invalid date (YYYY-MM) format", username);
        return Err("An error occurred".to_string());
    }

    let year = match date_parts[0].parse::<u16>() {
        Ok(year) => year,
        Err(_) => {
            error!("User '{}' provided a date with an invalid year", username);
            return Err("An error occurred".to_string());
        }
    };

    let month = match date_parts[1] {
        "01" | "02" | "03" | "04" | "05" | "06" | "07" | "08" | "09" | "10" | "11" | "12" => date_parts[1],
        _ => {
            error!("User '{}' provided a date with an invalid month", username);
            return Err("An error occurred".to_string());
        }
    };

    Ok(format!("{}-{}", year, month))
}

/// Returns an array consisting of the next and last YYYY-MM date stamps from the given year_month.
/// 
/// The first value is the last YYYY-MM date and the second value is the next YYYY-MM date.
pub(crate) fn next_last_months(year_month: &str) -> Result<[String; 2], ParseIntError> {
    let date_parts: Vec<u32> = year_month.split("-").into_iter().map(|p| p.parse::<u32>()).collect::<Result<Vec<u32>, ParseIntError>>()?;
    let year = date_parts[0];
    let month = date_parts[1];

    let next_month = month % 12 + 1;
    let last_m = month - 1;
    let last_month = if last_m == 0 { 12 } else { last_m };

    let new_year1 = if next_month == 1 { year + 1 } else { year };
    let new_year2 = if last_month == 12 { year - 1 } else { year };

    let stamp1 = format!("{}-{:0>2}", new_year2, last_month);
    let stamp2 = format!("{}-{:0>2}", new_year1, next_month);

    Ok([stamp1, stamp2])
}
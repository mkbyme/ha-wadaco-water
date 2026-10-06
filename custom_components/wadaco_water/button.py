"""Refresh button for Wadaco Nước Sạch."""

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    CONF_CUSTOMER_CODE,
    CONF_DEVICE_MANUFACTURER,
    CONF_DEVICE_MODEL,
    CONF_DEVICE_NAME,
    CONF_DEVICE_SW_VERSION,
    DOMAIN,
)


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
):
    """Setup the button platform."""
    entry_config = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([WadacoRefreshButton(entry_config)])


class WadacoRefreshButton(ButtonEntity):
    """Button that forces an immediate data refresh."""

    _attr_icon = "mdi:refresh"

    def __init__(self, entry_config: dict) -> None:
        self._entry_config = entry_config
        code = entry_config[CONF_CUSTOMER_CODE]
        self._code = code
        self._device_name = f"{CONF_DEVICE_NAME}: {code}"
        self._attr_name = f"{self._device_name} Làm mới dữ liệu"
        self._attr_unique_id = f"{code}_refresh".lower()
        self.entity_id = f"button.{code}_refresh".lower()

    async def async_press(self) -> None:
        # Sensor platform sets up the coordinator, possibly after this entity.
        coordinator = self._entry_config.get("coordinator")
        if coordinator is not None:
            await coordinator.async_request_refresh()

    @property
    def device_info(self) -> DeviceInfo:
        return DeviceInfo(
            name=self._device_name,
            identifiers={(DOMAIN, self._code)},
            manufacturer=CONF_DEVICE_MANUFACTURER,
            sw_version=CONF_DEVICE_SW_VERSION,
            model=CONF_DEVICE_MODEL,
        )

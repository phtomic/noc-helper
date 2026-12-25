import type { MonitoringIntegrationType } from '@prisma/client';
import type { MonitoringConnector } from '../integrations.types';
import { DudeConnector } from './dude.connector';
import { MonstaConnector } from './monsta.connector';
import { ZabbixConnector } from './zabbix.connector';

const zabbixConnector = new ZabbixConnector();
const monstaConnector = new MonstaConnector();
const dudeConnector = new DudeConnector();

export function getMonitoringConnector(type: MonitoringIntegrationType): MonitoringConnector {
  switch (type) {
    case 'ZABBIX':
      return zabbixConnector;
    case 'MONSTA':
      return monstaConnector;
    case 'THE_DUDE':
      return dudeConnector;
  }
}

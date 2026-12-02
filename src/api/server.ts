import { crearApp } from './app';
import { cargarConfig } from './config';
import { crearDependenciasEnMemoria } from './dependencias';

const config = cargarConfig();
const deps = await crearDependenciasEnMemoria({
  jwtSecreto: config.jwtSecreto,
  servicioDni: config.servicioDni,
  servicioSms: config.servicioSms,
});

crearApp(deps, config).listen(config.puerto, () => {
  console.log(`RutaPack API escuchando en http://localhost:${config.puerto}`);
  console.log(`Documentación Swagger: http://localhost:${config.puerto}/docs`);
  console.log('Usuarios demo: counter.aya, almacen.aya, counter.lim, almacen.lim, admin (clave: rutapack123)');
  const { servicioDni, servicioSms } = config;
  if (servicioDni.probabilidadFalla > 0 || servicioSms.probabilidadFalla > 0) {
    console.log(
      `Simulando fallas: DNI ${servicioDni.probabilidadFalla * 100}% · SMS ${servicioSms.probabilidadFalla * 100}%`,
    );
  }
});

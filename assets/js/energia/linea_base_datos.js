(() => {
    "use strict";

    function numero_valido(valor) {
        if (valor === undefined || valor === null || String(valor).trim() === "") return null;
        const numero = Number(valor);
        return Number.isFinite(numero) ? numero : null;
    }

    function normalizar_clave_periodo(inicio, fin, historico) {
        const f_inicio = String(inicio || "").trim();
        const f_fin = String(fin || "").trim();
        if (f_inicio && f_fin && f_fin >= f_inicio) {
            return { key: `fecha:${f_inicio}|${f_fin}`, label: `${f_inicio} – ${f_fin}`, historical: false, start: f_inicio, end: f_fin };
        }
        const h = String(historico || "").trim();
        if (h) {
            return { key: `historico:${h.toLocaleLowerCase("es-MX")}`, label: `${h} (histórico)`, historical: true, start: "", end: "" };
        }
        return null;
    }

    function periodos_se_traslapan(a, b) {
        if (!a.start || !a.end || !b.start || !b.end) return false;
        return a.start <= b.end && b.start <= a.end;
    }

    function build_receipt_series(registros, service_id) {
        const lista = Array.isArray(registros)
            ? registros.filter(r => !service_id || String(r?.serviceId || "") === String(service_id))
            : [];

        const excluidos = {
            consumption: { invalidPeriod: 0, duplicatePeriod: 0, missingValue: 0 },
            invoice: { invalidPeriod: 0, duplicatePeriod: 0, missingValue: 0 }
        };

        const grupos = new Map();
        lista.forEach((registro, idx) => {
            const info_periodo = normalizar_clave_periodo(
                registro?.fechaInicio,
                registro?.fechaFin,
                registro?.periodoHistorico ?? registro?.nombrePeriodo
            );
            if (!info_periodo) {
                excluidos.consumption.invalidPeriod++;
                excluidos.invoice.invalidPeriod++;
                return;
            }
            if (!grupos.has(info_periodo.key)) {
                grupos.set(info_periodo.key, []);
            }
            grupos.get(info_periodo.key).push({ registro, info_periodo, idx });
        });

        const consumption = [];
        const invoices = [];

        grupos.forEach(items => {
            if (items.length > 1) {
                excluidos.consumption.duplicatePeriod += items.length;
                excluidos.invoice.duplicatePeriod += items.length;
                return;
            }
            const { registro, info_periodo } = items[0];
            const val_consumo = numero_valido(registro?.consumo);
            const val_importe = numero_valido(registro?.importe);

            if (val_consumo === null) {
                excluidos.consumption.missingValue++;
            } else {
                consumption.push({
                    label: info_periodo.label,
                    value: val_consumo,
                    historical: info_periodo.historical,
                    start: info_periodo.start,
                    end: info_periodo.end,
                    overlapsAnotherPeriod: false
                });
            }

            if (val_importe === null) {
                excluidos.invoice.missingValue++;
            } else {
                invoices.push({
                    label: info_periodo.label,
                    value: val_importe,
                    historical: info_periodo.historical,
                    start: info_periodo.start,
                    end: info_periodo.end,
                    overlapsAnotherPeriod: false
                });
            }
        });

        const ordenar = arr => arr.sort((a, b) => {
            if (a.start && b.start) return a.start.localeCompare(b.start);
            return a.label.localeCompare(b.label, "es-MX", { numeric: true });
        });

        ordenar(consumption);
        ordenar(invoices);

        let overlapping_periods = 0;
        for (let i = 0; i < consumption.length; i++) {
            for (let j = i + 1; j < consumption.length; j++) {
                if (periodos_se_traslapan(consumption[i], consumption[j])) {
                    consumption[i].overlapsAnotherPeriod = true;
                    consumption[j].overlapsAnotherPeriod = true;
                    overlapping_periods++;
                }
            }
        }
        for (let i = 0; i < invoices.length; i++) {
            for (let j = i + 1; j < invoices.length; j++) {
                if (periodos_se_traslapan(invoices[i], invoices[j])) {
                    invoices[i].overlapsAnotherPeriod = true;
                    invoices[j].overlapsAnotherPeriod = true;
                }
            }
        }

        return {
            consumption,
            invoices,
            excluded: excluidos,
            overlappingPeriods: overlapping_periods
        };
    }

    function summarize_pat_diagnosis(params = {}) {
        const servicios_campos = params.services || {};
        const general = params.general || {};
        const generacion = params.generation || {};
        const identities = params.identities || {};
        const generation_association = params.generationAssociation || {};
        const censuses = params.censuses || {};
        const annual_energy_api = params.annualEnergy || window.AEEHAnnualEnergy;
        const census_calc_api = params.censusCalculations || window.AEEHCensusCalculations;

        const cantidad_raw = servicios_campos.cantidadMedidores;
        const cantidad_num = Number.parseInt(cantidad_raw, 10);
        const service_count = Number.isInteger(cantidad_num) && cantidad_num >= 0 ? cantidad_num : 0;

        let calculo_anual = null;
        if (typeof annual_energy_api?.calcularDesdeCampos === "function") {
            calculo_anual = annual_energy_api.calcularDesdeCampos({
                servicios: servicios_campos,
                superficieConstruida: general.superficieConstruida
            });
        }

        const servicios_anuales_map = new Map(
            (calculo_anual?.servicios || []).map(item => [item.indice, item])
        );

        const services = [];
        const census_by_service = [];

        for (let i = 1; i <= service_count; i++) {
            const service_id = String(servicios_campos[`servicioIdentidad_${i}`] || identities.activeByIndex?.[i] || "").trim();
            const annual_item = servicios_anuales_map.get(i) || null;
            const service_number = String(servicios_campos[`servicio_${i}`] || "").trim();
            const service_type = String(servicios_campos[`tipoServicio_${i}`] || servicios_campos[`tipo_${i}`] || "").trim();
            const service_tariff = String(servicios_campos[`tarifa_${i}`] || "").trim();

            services.push({
                index: i,
                serviceId: service_id,
                type: service_type,
                tariff: service_tariff,
                number: service_number,
                annualAvailable: Boolean(annual_item?.disponible),
                annualConsumption: annual_item?.disponible ? annual_item.consumoAnual : null,
                annualStart: annual_item?.disponible ? annual_item.inicio : "",
                annualEnd: annual_item?.disponible ? annual_item.fin : "",
                annualReason: annual_item?.razon || "No se validó una ventana anual para este servicio."
            });

            const censo = service_id ? (censuses.services?.[service_id] || null) : null;
            if (!censo) {
                census_by_service.push({
                    serviceIndex: i,
                    available: false,
                    categories: [],
                    reason: "Este servicio no tiene un Censo de Carga registrado."
                });
            } else if (typeof census_calc_api?.calculateCategoryDistribution === "function") {
                const dist = census_calc_api.calculateCategoryDistribution(censo);
                if (dist?.available) {
                    census_by_service.push({
                        serviceIndex: i,
                        available: true,
                        categories: (dist.categories || []).map(cat => ({
                            name: cat.name,
                            percentage: cat.percent ?? cat.percentage ?? 0
                        })),
                        reason: ""
                    });
                } else {
                    census_by_service.push({
                        serviceIndex: i,
                        available: false,
                        categories: [],
                        reason: dist?.reason || "No fue posible calcular la distribución del Censo."
                    });
                }
            } else {
                census_by_service.push({
                    serviceIndex: i,
                    available: false,
                    categories: [],
                    reason: "Cálculo de distribución del Censo no disponible."
                });
            }
        }

        const annual_available = Boolean(calculo_anual?.disponible);
        const surface_value = calculo_anual?.porMetroCuadrado ?? null;

        let gen_state = "pending";
        if (generacion.tieneGeneracion === "no") {
            gen_state = "not-registered";
        } else if (generacion.tieneGeneracion === "si") {
            gen_state = "registered";
        }

        const nombres_tipo = {
            fotovoltaico: "Fotovoltaico",
            eolico: "Eólico",
            cogeneracion: "Cogeneración",
            emergencia: "Planta de emergencia",
            otro: "Otro"
        };
        const gen_type = nombres_tipo[generacion.tipoSistema] || String(generacion.tipoSistema || "").trim();
        const installed_capacity = numero_valido(
            generacion.capacidadInstalada ??
            generacion.capacidadGenerador ??
            generacion.potenciaElectrica ??
            generacion.potenciaAerogenerador ??
            generacion.capacidadInversores
        );

        const esquema = String(generacion.esquemaOperacion || "").trim();
        let assoc_status = "missing";
        let assoc_service = null;
        if (["Sistema Aislado (Off-Grid)", "Planta de Emergencia"].includes(esquema)) {
            assoc_status = "not-required";
        } else if (generation_association.serviceId) {
            const matched = services.find(s => s.serviceId === generation_association.serviceId);
            if (matched) {
                assoc_status = "validated";
                assoc_service = matched;
            }
        }

        return {
            annual: {
                available: annual_available,
                consumption: annual_available ? calculo_anual.consumoAnual : null,
                start: annual_available ? calculo_anual.inicio : "",
                end: annual_available ? calculo_anual.fin : "",
                reason: calculo_anual?.razon || "Información anual insuficiente en los servicios eléctricos."
            },
            billing: {
                available: false,
                reason: "Cobertura anual o facturación insuficiente."
            },
            surfaceConsumption: {
                available: surface_value !== null,
                value: surface_value,
                reason: calculo_anual?.razonMetroCuadrado || calculo_anual?.razon || "Consumo anual o superficie no disponible."
            },
            serviceCount: service_count,
            services,
            censusByService: census_by_service,
            generation: {
                state: gen_state,
                type: gen_type,
                otherDescription: String(generacion.descripcionOtroSistema || "").trim(),
                installedCapacity: installed_capacity,
                association: {
                    status: assoc_status,
                    service: assoc_service
                }
            }
        };
    }

    window.AEEHLineBaseData = {
        buildReceiptSeries: build_receipt_series,
        summarizePatDiagnosis: summarize_pat_diagnosis
    };
})();
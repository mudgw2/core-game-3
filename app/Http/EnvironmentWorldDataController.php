<?php
declare(strict_types=1);

namespace Core\Http;

final class EnvironmentWorldDataController
{
    private const HEX = '0123456789ABCDEF';

    public function show(): void
    {
        try {
            $seed = trim((string)($_GET['seed'] ?? '1337'));
            $systemNumber = filter_var($_GET['system'] ?? 1, FILTER_VALIDATE_INT);
            $worldSlot = filter_var($_GET['world'] ?? 1, FILTER_VALIDATE_INT);
            if ($seed === '' || strlen($seed) > 120) throw new \InvalidArgumentException('Seed must contain 1–120 characters.');
            if ($systemNumber === false || $systemNumber < 1 || $systemNumber > 100) throw new \InvalidArgumentException('System must be between 1 and 100.');
            if ($worldSlot === false || $worldSlot < 1 || $worldSlot > 32) throw new \InvalidArgumentException('World slot must be between 1 and 32.');

            $universe = $this->universe($seed);
            $system = $universe['systems'][$systemNumber - 1] ?? null;
            if ($system === null) throw new \OutOfBoundsException('That system does not exist in this generated universe.');
            $world = $this->world($seed, $system, $worldSlot);
            if ($world === null) throw new \OutOfBoundsException('That world slot does not exist in this system.');

            header('Content-Type: application/json; charset=utf-8');
            header('Cache-Control: no-store');
            echo json_encode([
                'schema_version' => 1,
                'source' => 'CORE legacy authoritative generation rules',
                'universe' => ['id' => $universe['id'], 'seed' => $seed, 'generator_version' => 3],
                'constellation' => ['id' => $system['constellation_id'], 'seed' => $system['constellation_seed']],
                'system' => ['id' => $system['id'], 'seed' => $system['seed'], 'name' => $system['name'], 'ordinal' => $systemNumber, 'star' => $system['star']],
                'world' => $world,
                'environment' => $this->environment($world),
            ], JSON_THROW_ON_ERROR);
        } catch (\InvalidArgumentException|\OutOfBoundsException $error) {
            http_response_code(400);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode(['error' => $error->getMessage()]);
        }
    }

    private function universe(string $seed): array
    {
        $hash = hash('sha256', $seed);
        $count = 8 + (hexdec(substr($hash, 24, 2)) % 9) + 4;
        $regions = max(3, min(7, (int)ceil($count / 4)));
        $remaining = $count; $systems = []; $ordinal = 0;
        for ($region = 0; $region < $regions; $region++) {
            $ch = hash('sha256', $hash . ':constellation:' . $region);
            $left = $regions - $region;
            $n = $region === $regions - 1 ? $remaining : max(1, min(5, (int)ceil($remaining / $left)));
            $n = min($n, $remaining - ($left - 1)); $remaining -= $n;
            $cid = 'con_' . substr($ch, 0, 16);
            $cs = 'CON-' . strtoupper(substr(hash('sha256', "CORE-CONSTELLATION-SEED-V1\n" . $seed . "\n" . $cid), 0, 24));
            for ($local = 0; $local < $n; $local++) {
                $sh = hash('sha256', $ch . ':system:' . $local);
                $sid = 'sys_' . substr($sh, 0, 16);
                $ss = 'SYS-' . strtoupper(substr(hash('sha256', "CORE-SYSTEM-SEED-V2\n" . $cs . "\n" . $sid), 0, 24));
                $class = ['O','B','A','F','G','K','M'][hexdec(substr($sh, 12, 2)) % 7];
                $roll = hexdec(substr($sh, 8, 2)) % 100;
                $classification = $roll < 25 ? 'anomalous' : ($roll < 60 ? 'nebula-adjacent' : ($roll < 90 ? 'binary' : 'ordinary'));
                $systems[] = ['id'=>$sid,'seed'=>$ss,'name'=>'System '.str_pad((string)($ordinal+1),2,'0',STR_PAD_LEFT),'constellation_id'=>$cid,'constellation_seed'=>$cs,'classification'=>$classification,'star'=>['id'=>'star_'.substr(hash('sha256',$sid.':primary-star'),0,16),'spectral_class'=>$class,'is_binary'=>$classification==='binary']];
                $ordinal++;
            }
        }
        return ['id'=>'uni_'.substr($hash,0,24),'systems'=>$systems];
    }

    private function world(string $universeSeed, array $system, int $wanted): ?array
    {
        $sid = $system['id']; $systemSeed = $system['seed'];
        $sh = hash('sha256', "CORE-WORLD-GENERATION-V2\n" . $systemSeed . "\n" . $sid);
        $count = 1 + $this->roll($sh,0,2,0,8);
        if ($wanted > $count) return null;
        $slot = $wanted;
        $ws = 'WLD-' . strtoupper(substr(hash('sha256', "CORE-WORLD-SEED-V1\n" . $systemSeed . ':world:' . $slot),0,24));
        $h = hash('sha256', "CORE-WORLD-PROFILE-V2\n" . $ws);
        $roll = $this->roll($h,0,2,0,255);
        $size=$this->roll($h,2,4,0,10); $atmo=$this->roll($h,6,4,0,15); $hydro=$this->roll($h,10,4,0,10);
        $pop=$this->roll($h,14,4,0,10); $gov=$pop===0?0:$this->roll($h,18,4,0,15);
        $law=$pop===0?0:$this->roll($h,22,4,0,15); $tech=$this->roll($h,26,4,0,15);
        $port=['A','B','C','D','E','X'][$this->roll($h,30,2,0,5)];
        if($roll<16){$type='gas_giant';$size=10;$atmo=10+$this->roll($h,32,2,0,5);$hydro=0;$pop=$gov=$law=0;$tech=$this->roll($h,34,2,0,15);$port='X';}
        elseif($size===0)$type='asteroid';
        elseif($atmo===0)$type='airless';
        elseif($atmo>=10)$type='exotic';
        elseif($hydro>=7)$type='ocean';
        elseif($hydro<=1)$type='desert';
        elseif($size>=8)$type='large_terrestrial';
        else $type='temperate';
        if($atmo===0 && $type!=='gas_giant')$hydro=0;
        $uwp=$port.self::HEX[$size].self::HEX[$atmo].self::HEX[$hydro].self::HEX[$pop].self::HEX[$gov].self::HEX[$law].self::HEX[$tech];
        $id='wld_'.substr($h,0,20);
        return ['id'=>$id,'seed'=>$ws,'system_seed'=>$systemSeed,'system_id'=>$sid,'constellation_id'=>$system['constellation_id'],'name'=>'World '.preg_replace('/^System\\s+/i','',$system['name']).'-'.$slot,'orbital_slot'=>$slot,'type'=>$type,'uwp'=>$uwp,'starport'=>$port,'size'=>$size,'atmosphere'=>$atmo,'hydrographics'=>$hydro,'population'=>$pop,'government'=>$gov,'law_level'=>$law,'tech_level'=>$tech];
    }

    private function environment(array $world): array
    {
        $a=(int)$world['atmosphere']; $h=(int)$world['hydrographics'];
        $solid=!in_array($world['type'],['gas_giant','asteroid'],true);
        $water=$solid && $a>0 && $h>0;
        return ['atmosphere_code'=>$a,'hydrographics_code'=>$h,'solid_surface'=>$solid,'has_atmosphere'=>$a>0,'surface_water_allowed'=>$water,'surface_hydrographics_fraction'=>$water?$h/10:0.0,'ordinary_vegetation_allowed'=>$solid && $a>=4 && $a<=9 && $h>0];
    }

    private function roll(string $hash,int $offset,int $length=2,int $min=0,int $max=255): int
    {
        return $min + (hexdec(substr($hash,$offset,$length)) % ($max-$min+1));
    }
}
